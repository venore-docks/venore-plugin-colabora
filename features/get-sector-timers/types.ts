import type { OperationResult } from "@venore/plugin-sdk";
import type { FlowStepKey } from "../../contracts/types";
import type { StepStat, TimeBasis } from "../../shared/sector-timers";
import type { SectorNode, SectorSelection } from "../../shared/sector-tree";

export type SectorTimersInput = {
  // Um setor (grupo do Zammad) dentre os que a pessoa gerencia; ausente = todos eles.
  groupId?: number;
  // Um setor principal inteiro (ele e os subsetores), pelo nome. Vale quando não há `groupId`.
  area?: string;
  // Janela de leitura, em dias.
  days: 7 | 30 | 90;
  // Tempo útil (calendário do Zammad, o padrão) ou corrido (relógio).
  basis: TimeBasis;
};

export type SectorTimersAgent = { id: number; name: string; tickets: number; workS: number };
export type SectorTimersSlow = { ticketId: number; number: string | null; title: string | null; step: FlowStepKey; label: string; seconds: number };

export type SectorTimersView = {
  sectors: SectorNode[];
  selection: SectorSelection;
  days: 7 | 30 | 90;
  basis: TimeBasis;
  // Chamados com tempo registrado na janela.
  tickets: number;
  steps: StepStat[];
  agents: SectorTimersAgent[];
  slowest: SectorTimersSlow[];
  // Chamados abertos do setor e quantos deles ainda não têm registro (o botão "Atualizar registros" cobre).
  open: number;
  unregistered: number;
};

export type GetSectorTimersResult = OperationResult<SectorTimersView>;
