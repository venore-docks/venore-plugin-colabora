import "server-only";
import { cache } from "react";
import { isPluginActive } from "@venore/plugin-sdk";
import { resolveRequester } from "../../shared/requester";
import { getPlannerTicketContext } from "./service";
import type { PlannerTicketContext } from "./types";

// Exposto no barrel para o Planner (dependência opcional dele). Sem login, sem conta no Zammad ou Colabora desligado:
// null (o Planner trata como "não é da equipe"). Uma leitura por chamado por requisição.
export const getPlannerTicketContextHandler = cache(async (ticketId: number): Promise<PlannerTicketContext | null> => {
  if (!Number.isInteger(ticketId) || ticketId <= 0) return null;
  if (!(await isPluginActive("colabora"))) return null;
  const requester = await resolveRequester();
  if (!requester.success) return null;
  return getPlannerTicketContext(requester.data, ticketId);
});
