import "server-only";
import type { OperationResult } from "@venore/plugin-sdk";
import type { ZammadExpandedTicket } from "../contracts/zammad";
import { UNASSIGNED_OWNER_ID } from "./access-rules";
import { teamFor } from "./directory";
import { keepManagedGroups } from "./team-rules";
import type { Requester } from "./requester";
import { SwrCache } from "./snapshot-cache";
import { isSelfResolvedTicket } from "./self-service";
import { readTestRules } from "./test-rules";
import { testTicketIds, type TestRules } from "./test-tickets";
import { searchTestTicketIds, searchTicketsByOwner } from "./ticket-search";
import { isOpenTicket } from "./ticket-state";
import { onZammadWrite } from "./zammad-client";

// A leitura mais cara do Colabora: os chamados da fila e de CADA agente da equipe do gestor (1 + N buscas no Zammad,
// sem `expand` desde 2026-12: shared/ticket-search.ts). Fila, Início do gestor, Equipe e a carga por agente usam a mesma leitura, e ela
// fica em memória (shared/snapshot-cache.ts): trocar de aba, setor ou ordem na Fila não volta ao Zammad.
//
//   - fresca por COLABORA_QUEUE_CACHE_SECONDS (padrão 20 s; 0 desliga);
//   - até 1 min depois, entrega o que tem na hora e atualiza em segundo plano (v1.33.5: eram 5 min, e o Início, que
//     costuma ser a primeira tela depois de um tempo parado, mostrava a leitura antiga);
//   - toda escrita do plugin no Zammad (atribuir, autorizar, responder…) descarta o cache, e de novo alguns segundos
//     depois, para pegar o que os gatilhos do Zammad mudam em seguida (estado, responsável);
//   - o webhook do Zammad (routes/api/zammad-webhook.ts) também descarta: mudança feita direto no Zammad aparece na
//     próxima tela; sem o webhook, em até 1 min.
// Por gestor (os grupos que ele enxerga definem o que o Zammad devolve). Uma leitura só (v1.18.0): a busca já traz
// abertos e encerrados (os 100 mais recentes de cada responsável) e o modo "só abertos" filtra essa mesma leitura. Assim
// a aba Finalizado e o Início do gestor (que conta os finalizados) não custam buscas a mais.

const MAX_MEMBERS = 40;
const STALE_MS = 60 * 1000;
// Os gatilhos do Zammad rodam depois da escrita (mesma espera dos avisos push, shared/push-notify.ts).
const AFTER_TRIGGERS_MS = 3_000;

export type ManagerSnapshotRaw = {
  members: { id: number; name: string }[];
  // Sem responsável, abertos e encerrados (quem usa separa).
  unassigned: ZammadExpandedTicket[];
  // Os de cada agente (mesma ordem de `members`): só abertos, ou também encerrados com `includeClosed`.
  perMember: ZammadExpandedTicket[][];
  // Chamados com uma das tags de teste (só uma das regras: shared/test-tickets.ts). Use `statsScope`, não este campo.
  taggedIds: number[];
  // Regras de "chamado de teste" vigentes nesta leitura (setting `colabora.test-rules`; salvar descarta o cache).
  testRules: TestRules;
  // Todas as buscas responderam. Leitura incompleta não vai para o cache.
  complete: boolean;
};

function freshMs(): number {
  const raw = process.env.COLABORA_QUEUE_CACHE_SECONDS;
  if (raw === undefined || raw.trim() === "") return 20_000;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : 20_000;
}

// Em `globalThis` porque o Next pode carregar o módulo mais de uma vez no mesmo processo (rotas e ações).
const holder = globalThis as typeof globalThis & { __colaboraManagerSnapshots?: SwrCache<ManagerSnapshotRaw>; __colaboraManagerSnapshotsWired?: boolean };
const cache = (holder.__colaboraManagerSnapshots ??= new SwrCache<ManagerSnapshotRaw>({
  freshMs: freshMs(),
  staleMs: STALE_MS,
  isCacheable: (value) => value.complete,
}));
if (!holder.__colaboraManagerSnapshotsWired) {
  holder.__colaboraManagerSnapshotsWired = true;
  onZammadWrite(() => {
    cache.invalidate();
    setTimeout(() => cache.invalidate(), AFTER_TRIGGERS_MS);
  });
}

// Para os testes e para o webhook do Zammad (mudança feita fora do portal).
export function clearManagerSnapshots(): void {
  cache.invalidate();
}

async function fetchSnapshot(requester: Requester): Promise<OperationResult<ManagerSnapshotRaw>> {
  const team = await teamFor(requester);
  const members = team.members.slice(0, MAX_MEMBERS).map((member) => ({ id: member.id, name: member.name }));
  const testRules = await readTestRules();
  const [tests, unassigned, ...perMember] = await Promise.all([
    testRules.tags.length > 0 ? searchTestTicketIds(requester, testRules.tags) : Promise.resolve({ success: true as const, data: [] as number[] }),
    searchTicketsByOwner(requester, UNASSIGNED_OWNER_ID),
    ...members.map((member) => searchTicketsByOwner(requester, member.id)),
  ]);
  if (!unassigned.success) return unassigned;
  return {
    success: true,
    data: {
      members,
      unassigned: keepManagedGroups(unassigned.data, team.groupIds),
      perMember: perMember.map((found) => (found.success ? keepManagedGroups(found.data, team.groupIds) : [])),
      taggedIds: tests.success ? tests.data : [],
      testRules,
      // Sem a busca das tags, a leitura não vai para o cache (a próxima tenta de novo). Nessa leitura, as outras regras
      // (setor, título, exceções) continuam valendo.
      complete: tests.success && perMember.every((found) => found.success),
    },
  };
}

export type StatsScope = {
  // Tudo o que a pessoa enxerga agora no Zammad (abertos e encerrados, sem filtro de teste).
  visibleIds: Set<number>;
  // Os que ficam fora das contas: os de teste (vazio com "incluir chamados de teste" ligado) e os resolvidos pelo
  // próprio solicitante na abertura (shared/self-service.ts), que entram e saem no mesmo instante.
  testIds: Set<number>;
  // Os que entram nas contas.
  isCountable: (ticket: { id: number }) => boolean;
};

// O recorte de TODA estatística (Início do gestor, Tempos do setor, registro de histórico): só o que a pessoa enxerga, não
// é de teste e não foi resolvido na abertura. Os intervalos do banco passam pelo mesmo recorte (countableRows em
// shared/test-tickets.ts).
export function statsScope(snapshot: ManagerSnapshotRaw): StatsScope {
  const all = [...snapshot.unassigned, ...snapshot.perMember.flat()];
  const visibleIds = new Set(all.map((ticket) => ticket.id));
  const testIds = testTicketIds(all, snapshot.testRules, new Set(snapshot.taggedIds));
  for (const ticket of all) if (isSelfResolvedTicket(ticket)) testIds.add(ticket.id);
  return { visibleIds, testIds, isCountable: (ticket) => !testIds.has(ticket.id) };
}

export async function loadManagerSnapshot(requester: Requester, options: { includeClosed?: boolean } = {}): Promise<OperationResult<ManagerSnapshotRaw>> {
  const all = await cache.get(String(requester.zammadUser.id), () => fetchSnapshot(requester));
  if (!all.success || options.includeClosed) return all;
  return { success: true, data: { ...all.data, perMember: all.data.perMember.map((tickets) => tickets.filter(isOpenTicket)) } };
}
