import { resolveRequester } from "../../shared/requester";
import { getSectorTimers } from "./service";
import type { GetSectorTimersResult, SectorTimersInput } from "./types";

export async function getSectorTimersHandler(input: SectorTimersInput): Promise<GetSectorTimersResult> {
  const requester = await resolveRequester();
  if (!requester.success) return requester;
  return getSectorTimers(requester.data, input);
}
