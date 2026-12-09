import { runActAs } from "../../shared/act-as-server";
import { resolveRequester } from "../../shared/requester";
import { transferSector } from "./service";
import type { TransferSectorInput, TransferSectorResult } from "./types";

export async function transferSectorHandler(input: TransferSectorInput): Promise<TransferSectorResult> {
  const requester = await resolveRequester({ write: true });
  if (!requester.success) return requester;
  const { ticketId, groupId } = input;
  return runActAs(requester.data, { kind: "transfer-sector", ticketId, input: { ticketId, groupId } }, () => transferSector(requester.data, input));
}
