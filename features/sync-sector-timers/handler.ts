import { resolveRequester } from "../../shared/requester";
import { syncSectorTimers } from "./service";
import type { SyncSectorTimersInput, SyncSectorTimersResult } from "./types";

export async function syncSectorTimersHandler(input: SyncSectorTimersInput): Promise<SyncSectorTimersResult> {
  const requester = await resolveRequester();
  if (!requester.success) return requester;
  return syncSectorTimers(requester.data, input);
}
