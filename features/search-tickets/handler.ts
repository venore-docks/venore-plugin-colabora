import { resolveRequester } from "../../shared/requester";
import { searchTickets } from "./service";
import type { SearchTicketsResult, TicketFilter } from "./types";

export async function searchTicketsHandler(input: { term: string; filter?: TicketFilter }): Promise<SearchTicketsResult> {
  const requester = await resolveRequester();
  if (!requester.success) return requester;
  const filter: TicketFilter = input.filter === "open" || input.filter === "closed" ? input.filter : "all";
  return searchTickets(requester.data, { term: String(input.term ?? ""), filter });
}
