// Formato que o Planner (venore-plugin-planner, `TicketContext`) espera de `getPlannerTicketContext`. Os dois plugins
// não importam um do outro: o contrato é estrutural, pelo barrel. Mudar aqui = mudar lá.
import type { PlannerTicketInfo } from "../get-planner-tickets/types";

export type PlannerTicketContext = {
  ticket: { id: number; number: string; title: string; group: string };
  /** O mesmo chamado com estado, responsável e prazo (cabeçalho do planner de chamado). */
  info: PlannerTicketInfo;
  people: { email: string; name: string }[];
};
