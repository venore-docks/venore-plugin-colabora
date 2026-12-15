import "server-only";
import type { ZammadExpandedTicket } from "../../contracts/zammad";
import { managersOfGroup } from "../../shared/directory";
import { getPeople } from "../../shared/people";
import { zammadRequest } from "../../shared/zammad-client";
import { audienceOf, type PlannerTicketAudience } from "./audience";

// Exposto no barrel para o Planner: QUEM pode abrir um chamado pela regra do Colabora (responsável, solicitante e
// gestores do setor), em e-mails. Serve só para o Planner decidir quem RECEBE um aviso sobre o chamado (gestores do
// planner de chamado; divergência de estado). Nunca decide o que alguém VÊ: toda exibição continua lida em nome de
// quem vê. Sem sessão (pode vir do webhook ou de tarefa agendada), por isso lê com a conta de integração e devolve só
// e-mails, nada do chamado. Falha de leitura = null (ninguém é avisado).
export async function getPlannerTicketAudienceHandler(ticketId: number): Promise<PlannerTicketAudience | null> {
  try {
    if (!Number.isInteger(ticketId) || ticketId <= 0) return null;
    const result = await zammadRequest<ZammadExpandedTicket>(`tickets/${ticketId}`);
    if (!result.success || !result.data?.id) return null;
    const ticket = result.data;
    const managerIds = ticket.group_id ? await managersOfGroup(ticket.group_id).catch(() => []) : [];
    const people = await getPeople([ticket.owner_id ?? 0, ticket.customer_id ?? 0, ...managerIds]);
    const emailOf = (id: number | null | undefined) => (id ? (people.get(id)?.email ?? null) : null);
    return audienceOf(emailOf(ticket.owner_id), emailOf(ticket.customer_id), managerIds.map(emailOf));
  } catch {
    console.warn(`[colabora] publico do chamado ${ticketId} indisponivel para o planner`);
    return null;
  }
}
