import type { OperationResult } from "@venore/plugin-sdk";
import type { TicketSummary } from "../../contracts/types";
import type { AgentStats } from "../../shared/agent-stats";
import type { SerializedCalendar } from "../../shared/business-hours";

// Dados do dashboard "Meu atendimento": só o que está atribuído ao próprio agente.
export type AgentDashboardData = {
  stats: AgentStats;
  /** O solicitante falou por último: mais urgentes e mais antigos primeiro (até 5). */
  needsReply: TicketSummary[];
  /** Esperando a resposta do solicitante (até 5). */
  awaitingRequester: TicketSummary[];
  /** O resto dos atribuídos (até 5). */
  inProgress: TicketSummary[];
  /** Concluídos: falta só o solicitante aceitar (até 5). */
  done: TicketSummary[];
  /** Calendário de atendimento, para os relógios de tempo e prazo (v1.19.0). */
  calendar: SerializedCalendar;
};
export type GetAgentDashboardResult = OperationResult<AgentDashboardData>;
