import type { OperationResult } from "@venore/plugin-sdk";
import type { Period } from "../../shared/manager-insights";
import type { SectorReportRow } from "../../shared/sector-report";
import type { TimeBasis } from "../../shared/sector-timers";

// ?area=<setor principal>, ?periodo=7|30|90, ?tempo=uteis|corrido.
export type DirectorReportInput = { area?: string; days: Period; basis: TimeBasis };

export type DirectorReportData = {
  days: Period;
  basis: TimeBasis;
  // Setor principal aberto (null = resumo de todos).
  area: { key: string; label: string } | null;
  total: SectorReportRow;
  // Resumo: um por setor principal. Com `area`: os subsetores dele.
  rows: SectorReportRow[];
  // Setores em que a leitura chegou ao limite de chamados (os mais recentes): os números podem estar subestimados.
  truncatedSectors: string[];
  measuredAt: string;
};

export type GetDirectorReportResult = OperationResult<DirectorReportData>;
