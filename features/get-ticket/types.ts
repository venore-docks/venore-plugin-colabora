import type { OperationResult } from "@venore/plugin-sdk";
import type { TicketDetail } from "../../contracts/types";

// asAgent: o app pede a visão de agente (atribuídos a ele e fila). O portal comum nunca pede.
export type GetTicketInput = { ticketId: number; asAgent?: boolean };
// Quem chama pode dar o id interno ou o número do chamado (o que vai na URL).
export type GetTicketHandlerInput = { ticketNumber: string; asAgent?: boolean } | GetTicketInput;
export type GetTicketResult = OperationResult<TicketDetail>;
