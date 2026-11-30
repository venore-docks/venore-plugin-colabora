import { normalizeName } from "./flow";
import { isOpenTicket } from "./ticket-state";

// Quais chamados precisam ter o histórico (re)registrado no banco do Colabora (v1.18.0). Puro: testado em
// history-coverage.test.ts. O registro roda quando a equipe abre o chamado, mas há mudanças que ninguém da equipe vê
// acontecer (o solicitante aprova e o gatilho do Zammad finaliza). Por isso não basta "tem registro": o estado atual
// registrado tem de bater com o do Zammad.

// Janela dos encerrados que ainda importam (o maior período do Início do gestor).
export const HISTORY_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export type CoverageTicket = { id: number; state?: string | null; group_id: number; owner_id: number | null; updated_at: string };
export type RegisteredState = { ticketId: number; stateName: string; groupId: number | null; agentId: number | null };

// Sem registro, ou o registro diz outro estado, setor ou responsável. Responsável null no registro = não informado
// (não compara).
export function needsSync(ticket: CoverageTicket, registered: RegisteredState | undefined): boolean {
  if (!registered) return true;
  if (normalizeName(registered.stateName) !== normalizeName(ticket.state ?? "")) return true;
  if (registered.groupId !== null && registered.groupId !== ticket.group_id) return true;
  if (registered.agentId !== null && ticket.owner_id !== null && registered.agentId !== ticket.owner_id) return true;
  return false;
}

// Os que entram na conta: abertos, e encerrados atualizados nos últimos 90 dias, dos setores escolhidos (sem repetir).
export function coverageCandidates<T extends CoverageTicket>(tickets: readonly T[], groupIds: readonly number[], now: Date): T[] {
  const since = now.getTime() - HISTORY_DAYS * DAY_MS;
  const byId = new Map<number, T>();
  for (const ticket of tickets) {
    if (!groupIds.includes(ticket.group_id)) continue;
    if (!isOpenTicket(ticket) && !(Date.parse(ticket.updated_at) >= since)) continue;
    byId.set(ticket.id, ticket);
  }
  return [...byId.values()];
}

// Os candidatos cujo registro está ausente ou desatualizado. Abertos primeiro (o que a tela mostra agora), depois os
// atualizados mais recentemente.
export function ticketsToSync<T extends CoverageTicket>(candidates: readonly T[], registered: readonly RegisteredState[]): T[] {
  const byTicket = new Map(registered.map((row) => [row.ticketId, row]));
  return candidates
    .filter((ticket) => needsSync(ticket, byTicket.get(ticket.id)))
    .sort((a, b) => Number(isOpenTicket(b)) - Number(isOpenTicket(a)) || b.updated_at.localeCompare(a.updated_at));
}
