import "server-only";
import { assigneesFor } from "../../shared/directory";
import { formatGroupName } from "../../shared/format";
import { loadTicketForViewer } from "../../shared/own-ticket";
import { getPerson } from "../../shared/people";
import type { Requester } from "../../shared/requester";
import { toPlannerTicketInfo } from "../get-planner-tickets/view";
import type { PlannerTicketContext } from "./types";

// O que o Planner precisa saber de um chamado: se quem está vendo é da EQUIPE dele (mesma regra da tela do chamado:
// `viewerMode` "agent") e quem do setor pode receber tarefa. Leitura leve: o chamado (uma chamada ao Zammad) e a equipe
// do setor (diretório em cache). Solicitante, chamado alheio ou "ver como" = null (o Planner identifica a pessoa pela
// conta do portal, que no "ver como" é a do admin, não a da pessoa vista).
export async function getPlannerTicketContext(requester: Requester, ticketId: number): Promise<PlannerTicketContext | null> {
  if (requester.viewAs) return null;
  const viewed = await loadTicketForViewer(requester, ticketId, true);
  if (!viewed.success || viewed.data.mode !== "agent") return null;
  const { ticket } = viewed.data;
  const team = await assigneesFor(ticket.group_id).catch(() => []);
  const people = team.flatMap((person) => (person.email ? [{ email: person.email.trim().toLowerCase(), name: person.name }] : []));
  const me = requester.email.trim().toLowerCase();
  if (!people.some((person) => person.email === me)) people.push({ email: me, name: requester.name ?? requester.zammadUser.firstname ?? me });
  const owner = ticket.owner_id ? await getPerson(ticket.owner_id) : null;
  return {
    info: toPlannerTicketInfo(ticket, owner, "agent"),
    ticket: { id: ticket.id, number: String(ticket.number), title: ticket.title, group: formatGroupName(ticket.group) },
    people,
  };
}
