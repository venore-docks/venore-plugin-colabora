import "server-only";
import { isPluginActive } from "@venore/plugin-sdk";
import { resolveRequester } from "../../shared/requester";
import { getPlannerTickets } from "./service";
import type { PlannerTicketInfo } from "./types";
import { cleanTicketIds } from "./view";

// Exposto no barrel para o Planner. Sem login, sem conta no Zammad ou Colabora desligado: lista vazia (o Planner mostra
// "Chamado restrito"). null só quando o Zammad não respondeu.
export async function getPlannerTicketsHandler(ticketIds: number[]): Promise<PlannerTicketInfo[] | null> {
  const ids = cleanTicketIds(ticketIds);
  if (ids.length === 0) return [];
  if (!(await isPluginActive("colabora"))) return [];
  const requester = await resolveRequester();
  if (!requester.success) return [];
  return getPlannerTickets(requester.data, ids);
}
