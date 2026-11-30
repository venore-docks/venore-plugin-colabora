import type { OperationResult } from "@venore/plugin-sdk";
import type { TicketSummary } from "../../contracts/types";
import type { SerializedCalendar } from "../../shared/business-hours";

// assigned  = os atribuídos à própria pessoa (agente, gestor, admin)
// queue     = sem responsável, nos grupos dela — SÓ gestor/admin (o agente comum não vê a fila)
// of-agent  = os atribuídos a um agente da equipe — SÓ gestor/admin
export type ListAgentTicketsInput = { kind: "assigned" } | { kind: "queue" } | { kind: "of-agent"; agentId: number };
// `calendar`: o calendário de atendimento, para os relógios de tempo e prazo das linhas (v1.19.0).
export type ListAgentTicketsResult = OperationResult<{ tickets: TicketSummary[]; calendar: SerializedCalendar }>;
