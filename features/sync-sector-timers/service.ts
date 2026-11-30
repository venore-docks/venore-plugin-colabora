import { isSupervisor } from "../../shared/access-rules";
import { staffRoleFor, teamFor } from "../../shared/directory";
import { loadManagerSnapshot } from "../../shared/manager-snapshot";
import type { Requester } from "../../shared/requester";
import { failure } from "../../shared/results";
import { isOpenTicket } from "../../shared/ticket-state";
import { listRegisteredTicketIds } from "../../shared/ticket-store";
import { syncTicketTimersById } from "../../shared/timer-sync";
import type { SyncSectorTimersInput, SyncSectorTimersResult } from "./types";

// Por clique: o Zammad leva ~0,3–0,8 s por histórico, então registra no máximo isto, em lotes pequenos.
const MAX_PER_RUN = 40;
const BATCH = 4;

// "Atualizar registros" (v1.16.0): lê o histórico dos chamados ABERTOS do setor que ainda não têm registro e grava os
// eventos e intervalos. Idempotente: clicar de novo só completa o que faltou. A tela do chamado também registra, a cada
// leitura da equipe; isto cobre o que ninguém abriu ainda.
export async function syncSectorTimers(requester: Requester, input: SyncSectorTimersInput): Promise<SyncSectorTimersResult> {
  if (!isSupervisor(await staffRoleFor(requester))) return failure("forbidden_timers", "Só o gestor atualiza os registros do setor.");
  const team = await teamFor(requester);
  if (input.groupId !== undefined && !team.groupIds.includes(input.groupId)) return failure("forbidden_group", "Você não gerencia este setor.");
  const selected = input.groupId === undefined ? team.groupIds : [input.groupId];

  const snapshot = await loadManagerSnapshot(requester);
  if (!snapshot.success) return snapshot;
  const candidates = [...snapshot.data.unassigned, ...snapshot.data.perMember.flat()].filter((ticket) => isOpenTicket(ticket) && selected.includes(ticket.group_id));
  const open = [...new Map(candidates.map((ticket) => [ticket.id, ticket])).values()];

  let registered: Set<number>;
  try {
    registered = new Set(await listRegisteredTicketIds(open.map((ticket) => ticket.id)));
  } catch {
    return failure("timers_unavailable", "Os registros de tempo estão indisponíveis agora. Tente de novo em instantes.");
  }
  const missing = open.filter((ticket) => !registered.has(ticket.id));
  const run = missing.slice(0, MAX_PER_RUN);

  let synced = 0;
  let failed = 0;
  for (let index = 0; index < run.length; index += BATCH) {
    const results = await Promise.all(
      run.slice(index, index + BATCH).map(async (ticket) => {
        try {
          return await syncTicketTimersById(requester, ticket);
        } catch {
          return false;
        }
      }),
    );
    for (const ok of results) {
      if (ok) synced += 1;
      else failed += 1;
    }
  }
  return { success: true, data: { synced, failed, remaining: missing.length - synced } };
}
