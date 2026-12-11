import type { OperationResult } from "@venore/plugin-sdk";
import type { FlowSeries, Period, StageBar } from "../../shared/manager-insights";
import type { BalancePoint, ListWindowInput, PausedTicketLine, SectorReportRow, SectorTicketLine, StateBreakdown } from "../../shared/sector-report";
import type { TimeBasis } from "../../shared/sector-timers";

// Chamados em pausa de um setor principal, com o motivo de cada um (rótulo já resolvido pelo Zammad).
export type PausedSector = {
  key: string;
  label: string;
  count: number;
  // Motivos do setor, mais comum primeiro.
  reasons: { label: string; count: number }[];
  tickets: (PausedTicketLine & { reasonLabel: string })[];
};

// ?area=<setor principal>, ?periodo=7|30|90, ?tempo=uteis|corrido.
export type DirectorReportInput = { area?: string; days: Period; basis: TimeBasis; listWindow?: ListWindowInput };

export type DirectorReportData = {
  // Chamados abertos no período da lista (`kind`, ou de `de` a `ate`) e onde estão agora. `invalid`: o intervalo informado não valeu.
  breakdown: StateBreakdown & { kind: "7" | "30" | "custom"; de: string | null; ate: string | null; invalid: boolean };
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
  // Tempo médio por etapa de cada setor principal (chave = a da linha). Setor sem registro não aparece.
  stagesByArea: Record<string, StageBar[]>;
  // Setores com chamado em pausa agora, o maior primeiro. `pauseReasonsKnown` = false: o banco dos motivos está fora do ar.
  pauses: PausedSector[];
  pauseReasonsKnown: boolean;
  // Chamados em aberto de cada setor principal (os mais urgentes primeiro, até o limite) e o total real.
  tickets: Record<string, { lines: SectorTicketLine[]; total: number }>;
  // Subsetores de cada setor principal (chave = nome do setor), para abrir o detalhe sem trocar de tela.
  children: Record<string, SectorReportRow[]>;
  // Gestor(es) de cada linha (chave da linha → nomes). Vazio = sem gestor definido no Zammad.
  managers: Record<string, string[]>;
  // Chamados em aberto ao longo do período.
  balance: BalancePoint[];
  // Quantos segundos tem "1 dia" na unidade escolhida (jornada do calendário ou 24 h).
  daySeconds: number;
  measuredAt: string;
};

export type GetDirectorReportResult = OperationResult<DirectorReportData>;
