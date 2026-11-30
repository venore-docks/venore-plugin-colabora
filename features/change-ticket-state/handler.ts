import { runActAs } from "../../shared/act-as-server";
import { resolveRequester } from "../../shared/requester";
import { changeTicketState } from "./service";
import type { ChangeTicketStateInput, ChangeTicketStateResult } from "./types";

export async function changeTicketStateHandler(input: ChangeTicketStateInput): Promise<ChangeTicketStateResult> {
  const requester = await resolveRequester({ write: true });
  if (!requester.success) return requester;
  return runActAs(requester.data, { kind: "change-ticket-state", ticketId: input.ticketId, input }, () => changeTicketState(requester.data, input));
}
