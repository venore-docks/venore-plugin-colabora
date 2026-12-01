import { runActAs } from "../../shared/act-as-server";
import { resolveRequester } from "../../shared/requester";
import { changeRequester } from "./service";
import type { ChangeRequesterInput, ChangeRequesterResult } from "./types";

export async function changeRequesterHandler(input: ChangeRequesterInput): Promise<ChangeRequesterResult> {
  const requester = await resolveRequester({ write: true });
  if (!requester.success) return requester;
  return runActAs(requester.data, { kind: "change-requester", ticketId: input.ticketId, input }, () => changeRequester(requester.data, input));
}
