import { isSupervisor } from "../../shared/access-rules";
import { staffRoleFor, teamFor } from "../../shared/directory";
import { coverageCandidates } from "../../shared/history-coverage";
import { loadManagerSnapshot } from "../../shared/manager-snapshot";
import type { Requester } from "../../shared/requester";
import { failure } from "../../shared/results";
import { pendingHistory, syncTicketsHistory } from "../../shared/timer-sync";
import type { SyncSectorTimersInput, SyncSectorTimersResult } from "./types";

// Por clique: o Zammad leva ~0,3–0,8 s por histórico, então registra no máximo isto.
const MAX_PER_RUN = 40;

// "Atualizar registros" (v1.16.0; v1.18.0 também os desatualizados): lê o histórico dos chamados do setor — abertos e
// encerrados nos últimos 90 dias — que não têm registro ou cujo registro ficou para trás (ex.: o solicitante finalizou e
// ninguém abriu o chamado depois) e grava os eventos e intervalos. Idempotente: clicar de novo só completa o que faltou.
export async function syncSectorTimers(requester: Requester, input: SyncSectorTimersInput): Promise<SyncSectorTimersResult> {
  if (!isSupervisor(await staffRoleFor(requester))) return failure("forbidden_timers", "Só o gestor atualiza os registros do setor.");
  const team = await teamFor(requester);
  if (input.groupId !== undefined && !team.groupIds.includes(input.groupId)) return failure("forbidden_group", "Você não gerencia este setor.");
  const selected = input.groupId === undefined ? team.groupIds : [input.groupId];

  const snapshot = await loadManagerSnapshot(requester, { includeClosed: true });
  if (!snapshot.success) return snapshot;
  // Chamados de teste (tag `teste`) não entram nas contas, então também não precisam de registro.
  const testIds = new Set(snapshot.data.testIds);
  const candidates = coverageCandidates([...snapshot.data.unassigned, ...snapshot.data.perMember.flat()].filter((ticket) => !testIds.has(ticket.id)), selected, new Date());

  let missing: typeof candidates;
  try {
    missing = await pendingHistory(candidates);
  } catch {
    return failure("timers_unavailable", "Os registros de tempo estão indisponíveis agora. Tente de novo em instantes.");
  }
  const { synced, failed } = await syncTicketsHistory(requester, missing, MAX_PER_RUN);
  return { success: true, data: { synced, failed, remaining: missing.length - synced } };
}
