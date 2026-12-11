import { resolveReportAccess } from "../../shared/report-access";
import { getDirectorReport } from "./service";
import type { DirectorReportInput, GetDirectorReportResult } from "./types";

// Quem pode ver (Diretor Geral ou flag Relatório Geral) e em nome de quem os chamados são lidos: shared/report-access.ts.
export async function getDirectorReportHandler(input: DirectorReportInput): Promise<GetDirectorReportResult> {
  const access = await resolveReportAccess();
  if (!access.success) return access;
  return getDirectorReport(access.data.reader, input);
}
