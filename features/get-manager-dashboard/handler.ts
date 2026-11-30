import { after } from "next/server";
import { isSupervisor } from "../../shared/access-rules";
import { staffRoleFor } from "../../shared/directory";
import { resolveRequester } from "../../shared/requester";
import { failure } from "../../shared/results";
import { autoSyncHistory } from "../../shared/timer-sync";
import { getManagerDashboard, getQueueBoard, getTeamLoads } from "./service";
import type { GetManagerDashboardResult, GetQueueBoardInput, GetQueueBoardResult, GetTeamLoadsResult, ManagerDashboardInput } from "./types";

// Tudo aqui é do gestor/admin: o agente comum não vê fila nem carga da equipe (a autorização fica no handler).
// O Início do gestor registra, DEPOIS de responder (`after`), uns poucos chamados com histórico pendente: a tela não
// espera, e a visita seguinte já vem mais completa.
export async function getManagerDashboardHandler(input: ManagerDashboardInput = {}): Promise<GetManagerDashboardResult> {
  const requester = await resolveRequester();
  if (!requester.success) return requester;
  if (!isSupervisor(await staffRoleFor(requester.data))) return failure("forbidden_team", "Só o gestor vê a gestão da equipe.");
  const result = await getManagerDashboard(requester.data, input);
  if (!result.success) return result;
  const { data, pendingTickets } = result.data;
  if (pendingTickets.length > 0) {
    const who = requester.data;
    after(() => autoSyncHistory(who, pendingTickets));
  }
  return { success: true, data };
}

export async function getQueueBoardHandler(input: GetQueueBoardInput = {}): Promise<GetQueueBoardResult> {
  const requester = await resolveRequester();
  if (!requester.success) return requester;
  if (!isSupervisor(await staffRoleFor(requester.data))) return failure("forbidden_queue", "A fila de chamados sem responsável é do gestor.");
  return getQueueBoard(requester.data, input);
}

export async function getTeamLoadsHandler(): Promise<GetTeamLoadsResult> {
  const requester = await resolveRequester();
  if (!requester.success) return requester;
  if (!isSupervisor(await staffRoleFor(requester.data))) return failure("forbidden_team", "Só o gestor vê a carga da equipe.");
  return getTeamLoads(requester.data);
}
