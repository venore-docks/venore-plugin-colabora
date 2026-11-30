import { runActAs } from "../../shared/act-as-server";
import { resolveRequester } from "../../shared/requester";
import { replyTicket } from "./service";
import type { ReplyTicketInput, ReplyTicketResult } from "./types";

export async function replyTicketHandler(input: ReplyTicketInput): Promise<ReplyTicketResult> {
  const requester = await resolveRequester({ write: true });
  if (!requester.success) return requester;
  return runActAs(requester.data, { kind: "reply-ticket", ticketId: input.ticketId, input }, () => replyTicket(requester.data, input));
}
