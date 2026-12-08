import type { OperationResult } from "@venore/plugin-sdk";
import type { FlowStepKey, TicketStateColor, TimeBudget } from "../../contracts/types";
import type { SerializedCalendar } from "../../shared/business-hours";
import type { ZammadExpandedTicket } from "../../contracts/zammad";
import type { AttentionReason, DeadlineBucket, DeadlineSummary, FlowSeries, Period, StageBar, StageLoads } from "../../shared/manager-insights";
import type { ManagerKpis, QueueSort, SectorChip } from "../../shared/manager-stats";
import type { TimeBasis } from "../../shared/sector-timers";
import type { SectorNode, SectorSelection } from "../../shared/sector-tree";
import type { QueueBucket, StageBucket } from "../../shared/queue-buckets";

// Quem pode receber um chamado e quanto já tem (null = carga desconhecida: fora da equipe lida).
export type AssigneeOption = { id: number; name: string; open: number | null; waiting: number | null };

// Um chamado da fila (sem responsável), pronto para a lista com alocação rápida.
export type QueueRow = {
  id: number;
  number: string;
  title: string;
  group: string;
  groupId: number;
  priorityId: number;
  priorityLabel: string;
  urgent: boolean;
  requesterName: string | null;
  // Há quanto tempo o chamado foi aberto (ms), calculado no servidor.
  ageMs: number;
  // Etapa do fluxo da FEM (null fora do fluxo), o estado para exibir e a aba da fila do gestor.
  step: FlowStepKey | null;
  stateLabel: string;
  stateColor: TicketStateColor;
  bucket: StageBucket;
  // Responsável (null = sem responsável).
  ownerId: number | null;
  ownerName: string | null;
  // Tags do chamado no Zammad (ex.: ajustes, rejeitado, nao-autorizado, reenviado).
  tags: string[];
  // Prazo de entrega (ISO) e tempo previsto (rótulo do Zammad); null = não definido.
  deadline: string | null;
  estimateLabel: string | null;
  // Tempo e prazo ao vivo (v1.19.0): só nas etapas de atendimento e nas linhas que vão para a tela.
  budget: TimeBudget | null;
};

// "Agora no setor" (v1.19.0): o que cada agente está fazendo agora. `current` = o chamado Em andamento (um por agente;
// havendo mais, o iniciado por último); `others` = tempo e prazo dos demais chamados dele nas etapas de atendimento
// (para contar estourados, acima do previsto e em risco). `idleSince` = quando saiu do último Em andamento (registro).
export type NowMember = {
  id: number;
  name: string;
  current: { id: number; number: string; title: string; budget: TimeBudget } | null;
  others: TimeBudget[];
  open: number;
  paused: number;
  idleSince: string | null;
};

// Opções de alocação por setor (grupo do Zammad), sem repetir por chamado.
export type AllocationOptions = {
  byGroup: Record<number, AssigneeOption[]>;
  // O agente menos carregado de cada setor (só quando há carga conhecida).
  suggestedByGroup: Record<number, number | null>;
};

// Filtros do Início do gestor (?setor=, ?periodo=7|30|90, ?tempo=uteis|corrido).
export type ManagerDashboardInput = { groupId?: number; area?: string; days?: Period; basis?: TimeBasis };

export type AttentionRow = QueueRow & { reason: AttentionReason; waitMs: number };

export type ManagerDashboardData = {
  // `openByGroup`: chamados em aberto (fora os de teste) por grupo, em TODOS os setores, para o número dos chips do filtro.
  filters: { sectors: SectorNode[]; selection: SectorSelection; days: Period; basis: TimeBasis; openByGroup: Record<number, number> };
  kpis: ManagerKpis;
  // Prazos dos chamados em atendimento (shared/manager-insights.ts).
  deadlines: DeadlineSummary;
  // Entraram × finalizados na janela, e quantos estão abertos agora.
  flow: FlowSeries & { openNow: number };
  // Mediana da abertura a Finalizado: na janela e na janela anterior, do mesmo tamanho.
  leadTime: { currentS: number | null; previousS: number | null; finished: number; daySeconds: number };
  // Tempo médio por etapa (null = banco indisponível).
  stages: StageBar[] | null;
  loads: StageLoads;
  // "Precisa de você": os primeiros (até 5) e o total.
  attention: { total: number; byReason: Partial<Record<AttentionReason, number>>; items: AttentionRow[] };
  allocation: AllocationOptions;
  flowStateIds: Partial<Record<FlowStepKey, number>>;
  // Histórico do banco: disponível e quantos chamados ainda estão sem registro ou com registro desatualizado.
  history: { available: boolean; pending: number };
  now: NowMember[];
  // Calendário de atendimento e o instante da leitura, para os relógios ao vivo.
  calendar: SerializedCalendar;
  measuredAt: string;
};

// O resultado e, à parte, os chamados com histórico pendente (o handler os registra depois de responder).
export type ManagerDashboardOutcome = { data: ManagerDashboardData; pendingTickets: ZammadExpandedTicket[] };

// `bucket`: a aba pedida (ausente = "abertos", todos os chamados abertos por etapa). `groupId` e `sort` valem em
// "abertos": o filtro de setor e a ordem das linhas dentro de cada etapa.
// `deadline` vale em "abertos": só os chamados em atendimento naquela faixa de prazo (vem dos gráficos do Início).
export type GetQueueBoardInput = { bucket?: QueueBucket; groupId?: number; area?: string; sort?: QueueSort; deadline?: DeadlineBucket };

export type QueueBoardData = {
  // A aba mostrada e as linhas DELA (só essas vêm com solicitante e tags).
  bucket: QueueBucket;
  items: QueueRow[];
  sectors: SectorChip[];
  // Os mesmos setores agrupados pelo principal (filtro em uma linha; `sectors` dá a contagem de cada um).
  sectorTree: SectorNode[];
  allocation: AllocationOptions;
  counts: Record<QueueBucket, number>;
  // Contagem por etapa depois do filtro de setor (igual a `counts` sem filtro): os totais dos subtítulos de "Em aberto".
  filteredCounts: Record<QueueBucket, number>;
  // Abas cuja contagem não foi calculada (Finalizado, fora da própria aba): a tela não mostra número.
  uncounted: QueueBucket[];
  // Id de cada estado do fluxo no Zammad (para os botões Autorizar, Não autorizar, Em análise).
  flowStateIds: Partial<Record<FlowStepKey, number>>;
  calendar: SerializedCalendar;
};

// Carga por agente (para a sugestão no detalhe do chamado).
export type TeamLoads = Record<number, { open: number; waiting: number }>;

export type GetManagerDashboardResult = OperationResult<ManagerDashboardData>;
export type ManagerDashboardOutcomeResult = OperationResult<ManagerDashboardOutcome>;
export type GetQueueBoardResult = OperationResult<QueueBoardData>;
export type GetTeamLoadsResult = OperationResult<TeamLoads>;
