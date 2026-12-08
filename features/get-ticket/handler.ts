import { resolveRequester } from "../../shared/requester";
import { findTicketIdByNumber } from "../../shared/ticket-search";
import { getTicket } from "./service";
import type { GetTicketHandlerInput, GetTicketResult } from "./types";

// O chamado vem pelo id interno ou pelo número (a URL usa o número): o número vira id aqui, na borda.
export async function getTicketHandler(input: GetTicketHandlerInput): Promise<GetTicketResult> {
  const requester = await resolveRequester();
  if (!requester.success) return requester;
  if ("ticketNumber" in input) {
    const id = await findTicketIdByNumber(requester.data, input.ticketNumber);
    if (!id.success) return id;
    return getTicket(requester.data, { ticketId: id.data, asAgent: input.asAgent });
  }
  return getTicket(requester.data, input);
}
