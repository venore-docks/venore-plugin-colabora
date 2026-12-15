import "server-only";
import type { ZammadExpandedTicket } from "../../contracts/zammad";
import { isStaff, isSupervisor, viewerMode } from "../../shared/access-rules";
import { managedGroupsFor, staffRoleFor } from "../../shared/directory";
import { getPeople } from "../../shared/people";
import type { Requester } from "../../shared/requester";
import { searchTickets } from "../../shared/ticket-search";
import type { PlannerTicketInfo } from "./types";
import { idQueries, toPlannerTicketInfo } from "./view";

// Os chamados (por id) que QUEM ESTÁ VENDO pode abrir no Colabora, com estado, responsável e prazo. É o que o Planner
// usa para mostrar o chamado ligado a uma tarefa: o que não volta daqui aparece lá como "Chamado restrito".
// A autorização é a mesma da busca e da tela do chamado, nas duas camadas: a leitura vai ao Zammad EM NOME da pessoa
// (só volta o que os grupos dela permitem; a conta de integração nunca decide) e cada resultado passa por `viewerMode`.
// Uma busca por bloco de ids, em vez de uma leitura por chamado. null = o Zammad não respondeu (diferente de "nenhum").
export async function getPlannerTickets(requester: Requester, ticketIds: number[]): Promise<PlannerTicketInfo[] | null> {
  if (ticketIds.length === 0) return [];
  // "Ver como": o Planner identifica a pessoa pela conta do portal (a do admin), não pela pessoa vista. Nada é liberado.
  if (requester.viewAs) return [];
  const wanted = new Set(ticketIds);
  const pages = await Promise.all(idQueries(ticketIds).map((query) => searchTickets(requester, { query, limit: "100" })));
  if (pages.every((page) => !page.success)) return null;
  const byId = new Map<number, ZammadExpandedTicket>();
  // A busca é só a peneira: fica quem foi pedido (o `id:` do Zammad não devolve outros, mas a regra não depende disso).
  for (const page of pages) if (page.success) for (const ticket of page.data) if (wanted.has(ticket.id)) byId.set(ticket.id, ticket);

  const meId = requester.zammadUser.id;
  const role = await staffRoleFor(requester);
  const staff = isStaff(role);
  const managed = isSupervisor(role) ? await managedGroupsFor(requester) : [];
  const visible = [...byId.values()].flatMap((ticket) => {
    const mode = viewerMode({ customerId: ticket.customer_id, ownerId: ticket.owner_id, meId, role, asAgent: staff, managesGroup: managed.includes(ticket.group_id) });
    return mode ? [{ ticket, mode }] : [];
  });
  const people = await getPeople(visible.map(({ ticket }) => ticket.owner_id ?? 0));
  return visible.map(({ ticket, mode }) => toPlannerTicketInfo(ticket, people.get(ticket.owner_id ?? 0) ?? null, mode));
}
