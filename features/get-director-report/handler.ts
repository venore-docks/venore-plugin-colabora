import { resolveRequester } from "../../shared/requester";
import { getDirectorReport } from "./service";
import type { DirectorReportInput, GetDirectorReportResult } from "./types";

export async function getDirectorReportHandler(input: DirectorReportInput): Promise<GetDirectorReportResult> {
  const requester = await resolveRequester();
  if (!requester.success) return requester;
  return getDirectorReport(requester.data, input);
}
