import { runActAs } from "../../shared/act-as-server";
import { resolveRequester } from "../../shared/requester";
import { customerRespond } from "./service";
import type { CustomerRespondInput, CustomerRespondResult } from "./types";

export async function customerRespondHandler(input: CustomerRespondInput): Promise<CustomerRespondResult> {
  const requester = await resolveRequester({ write: true });
  if (!requester.success) return requester;
  return runActAs(requester.data, { kind: "customer-respond", ticketId: input.ticketId, input }, () => customerRespond(requester.data, input));
}
