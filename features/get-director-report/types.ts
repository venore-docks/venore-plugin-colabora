import type { OperationResult } from "@venore/plugin-sdk";
import type { FlowSeries, Period, StageBar } from "../../shared/manager-insights";
import type { DirectorThresholds } from "../../shared/director-thresholds";
import type { BalancePoint, PauseReasonCount, SectorReportRow } from "../../shared/sector-report";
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
  // Entraram × finalizados do conjunto mostrado (todos os setores ou o setor aberto), por dia ou semana.
  flow: FlowSeries;
  // Tempo médio por etapa (registros do banco). null = banco indisponível agora.
  stages: StageBar[] | null;
  // Motivos das pausas em curso, do conjunto mostrado. Rótulos já resolvidos pelo Zammad. Vazio sem pausas ou sem banco.
  pauseReasons: (PauseReasonCount & { label: string })[];
  // Subsetores de cada setor principal (chave = nome do setor), para abrir o detalhe sem trocar de tela.
  children: Record<string, SectorReportRow[]>;
  // Gestor(es) de cada linha (chave da linha → nomes). Vazio = sem gestor definido no Zammad.
  managers: Record<string, string[]>;
  // Chamados em aberto ao longo do período.
  balance: BalancePoint[];
  // Limites de Crítico/Atenção em vigor (setting `colabora.director-thresholds`; o padrão é uma proposta).
  thresholds: DirectorThresholds;
  // Quantos segundos tem "1 dia" na unidade escolhida (jornada do calendário ou 24 h).
  daySeconds: number;
  measuredAt: string;
};

export type GetDirectorReportResult = OperationResult<DirectorReportData>;
