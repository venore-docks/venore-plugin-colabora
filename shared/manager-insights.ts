import { businessDaySeconds, businessSecondsBetween, localDate, type BusinessCalendar } from "./business-hours";
import { FLOW_STEPS, flowStepOf, type FlowStep } from "./flow";
import { isUrgentPriority } from "./manager-stats";
import type { StepStat, TimeBasis } from "./sector-timers";
import { isAwaitingDecision } from "./ticket-state";

// Gráficos do Início do gestor (v1.18.0). Puro: testado em manager-insights.test.ts. Responde a quatro perguntas:
//
//   a equipe está dando conta?   entraram × finalizados por dia (7 d) ou por semana (30/90 d)    flowSeries
//   o que está atrasado?         prazo de entrega dos chamados em atendimento                    deadlineBucketOf / deadlineSummary
//   onde os chamados param?      tempo médio por etapa, separando a vez da equipe e a do solicitante   stageBars
//   quem está sobrecarregado?    abertos de cada agente, por estado                              stageLoads
//
// e termina na lista "Precisa de você" (attentionItems): um motivo por chamado, o mais grave primeiro.

const DAY_MS = 24 * 60 * 60 * 1000;

// ── Prazos ──────────────────────────────────────────────────────────────────────────────────────────────────────────

// O prazo de entrega só vale com alguém trabalhando: antes de atribuir ainda não há compromisso, e em Concluído já foi
// entregue (vencer depois disso não é atraso da equipe).
export const DEADLINE_STEPS: readonly FlowStep[] = ["atribuido", "em_andamento", "em_pausa", "aguardando_solicitante"];
// "Vence em breve" = em até 2 dias úteis.
export const SOON_BUSINESS_DAYS = 2;

export type DeadlineBucket = "vencido" | "em_breve" | "no_prazo" | "sem_prazo";
export const DEADLINE_BUCKETS: readonly DeadlineBucket[] = ["vencido", "em_breve", "no_prazo", "sem_prazo"];

export const DEADLINE_LABELS: Record<DeadlineBucket, string> = {
  vencido: "Prazo vencido",
  em_breve: `Vence em até ${SOON_BUSINESS_DAYS} dias úteis`,
  no_prazo: "No prazo",
  sem_prazo: "Sem prazo",
};

export function parseDeadlineFilter(value: string | undefined): DeadlineBucket | undefined {
  return (DEADLINE_BUCKETS as readonly string[]).includes(value ?? "") ? (value as DeadlineBucket) : undefined;
}

export type DeadlineInput = { step: FlowStep | null; ownerId: number | null; deadline: string | null };

// null = o prazo não se aplica a este chamado (sem responsável ou fora das etapas de trabalho). Chamado fora do fluxo
// da FEM (step null) com responsável conta como em atendimento.
export function deadlineBucketOf(ticket: DeadlineInput, now: Date, calendar: BusinessCalendar): DeadlineBucket | null {
  if (ticket.ownerId === null) return null;
  if (ticket.step !== null && !DEADLINE_STEPS.includes(ticket.step)) return null;
  if (!ticket.deadline) return "sem_prazo";
  const due = new Date(ticket.deadline);
  if (Number.isNaN(due.getTime())) return "sem_prazo";
  if (due.getTime() < now.getTime()) return "vencido";
  return businessSecondsBetween(now, due, calendar) <= SOON_BUSINESS_DAYS * businessDaySeconds(calendar) ? "em_breve" : "no_prazo";
}

export type DeadlineSummary = Record<DeadlineBucket, number> & { tracked: number };

export function deadlineSummary(tickets: readonly DeadlineInput[], now: Date, calendar: BusinessCalendar): DeadlineSummary {
  const summary: DeadlineSummary = { vencido: 0, em_breve: 0, no_prazo: 0, sem_prazo: 0, tracked: 0 };
  for (const ticket of tickets) {
    const bucket = deadlineBucketOf(ticket, now, calendar);
    if (!bucket) continue;
    summary[bucket] += 1;
    summary.tracked += 1;
  }
  return summary;
}

// ── Entraram × finalizados ──────────────────────────────────────────────────────────────────────────────────────────

export type FlowBucket = { key: string; label: string; entered: number; finished: number };
export type FlowSeries = { granularity: "dia" | "semana"; buckets: FlowBucket[]; entered: number; finished: number };

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) + days * DAY_MS).toISOString().slice(0, 10);
}

// Segunda-feira da semana de uma data local "YYYY-MM-DD".
function mondayOf(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}

function shortDate(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

// Os chamados que ENTRARAM (data de abertura) e os que foram FINALIZADOS (entrada em Finalizado) na janela, por dia
// local (janela de 7 dias) ou por semana começando na segunda (30 e 90 dias). Datas no fuso do calendário.
export function flowSeries(entered: readonly Date[], finished: readonly Date[], options: { now: Date; days: number; timezone: string }): FlowSeries {
  const { now, days, timezone } = options;
  const daily = days <= 7;
  const today = localDate(timezone, now.getTime());
  const first = addDays(today, -(days - 1));
  const keyOf = (date: string) => (daily ? date : mondayOf(date));

  const buckets: FlowBucket[] = [];
  for (let key = keyOf(first); key <= today; key = addDays(key, daily ? 1 : 7)) {
    buckets.push({ key, label: shortDate(key), entered: 0, finished: 0 });
  }
  const index = new Map(buckets.map((bucket, position) => [bucket.key, position]));
  const place = (dates: readonly Date[], field: "entered" | "finished") => {
    let total = 0;
    for (const date of dates) {
      const local = localDate(timezone, date.getTime());
      if (local < first || local > today) continue;
      const position = index.get(keyOf(local));
      if (position === undefined) continue;
      buckets[position][field] += 1;
      total += 1;
    }
    return total;
  };
  const enteredTotal = place(entered, "entered");
  const finishedTotal = place(finished, "finished");
  return { granularity: daily ? "dia" : "semana", buckets, entered: enteredTotal, finished: finishedTotal };
}

// ── Tempo até finalizar ─────────────────────────────────────────────────────────────────────────────────────────────

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

export type LeadItem = { createdAt: Date; finishedAt: Date };

// Mediana (segundos) da abertura até Finalizado. Mediana, não média: um chamado de 60 dias não distorce o número.
export function leadTimeSeconds(items: readonly LeadItem[], basis: TimeBasis, calendar: BusinessCalendar): number | null {
  return median(
    items
      .filter((item) => item.finishedAt.getTime() >= item.createdAt.getTime())
      .map((item) =>
        basis === "uteis" ? businessSecondsBetween(item.createdAt, item.finishedAt, calendar) : Math.floor((item.finishedAt.getTime() - item.createdAt.getTime()) / 1000),
      ),
  );
}

// ── Onde os chamados param ──────────────────────────────────────────────────────────────────────────────────────────

// Etapas em que a vez é do solicitante (responder, aceitar a entrega, reenviar): entram no gráfico em cinza e nunca são
// apontadas como gargalo da equipe.
export const REQUESTER_STEPS: readonly FlowStep[] = ["aguardando_solicitante", "concluido", "nao_autorizado"];

export type StageBar = { step: FlowStep; label: string; averageS: number; tickets: number; turn: "equipe" | "solicitante"; bottleneck: boolean };

export function stageBars(steps: readonly StepStat[]): StageBar[] {
  const bars: StageBar[] = steps.map((step) => ({
    step: step.step,
    label: step.label,
    averageS: step.averageS,
    tickets: step.tickets,
    turn: REQUESTER_STEPS.includes(step.step) ? "solicitante" : "equipe",
    bottleneck: false,
  }));
  // Gargalo = a etapa da equipe com a maior média, só quando há com o que comparar.
  const team = bars.filter((bar) => bar.turn === "equipe" && bar.averageS > 0);
  if (team.length >= 2) {
    const worst = team.reduce((max, bar) => (bar.averageS > max.averageS ? bar : max));
    worst.bottleneck = true;
  }
  return bars;
}

// ── Carga por agente ────────────────────────────────────────────────────────────────────────────────────────────────

export type LoadSegment = "em_andamento" | "atribuido" | "em_pausa" | "aguardando_solicitante" | "outros";
export const LOAD_SEGMENTS: readonly LoadSegment[] = ["em_andamento", "atribuido", "em_pausa", "aguardando_solicitante", "outros"];

export type AgentStageLoad = { id: number; name: string; total: number; segments: Record<LoadSegment, number> };
export type StageLoads = { busy: AgentStageLoad[]; idle: { id: number; name: string }[]; average: number };

function segmentOf(state: string): LoadSegment {
  const step = flowStepOf(state);
  if (step === "em_andamento" || step === "atribuido" || step === "em_pausa" || step === "aguardando_solicitante") return step;
  // Fora do fluxo da FEM, aberto com responsável = em atendimento.
  if (step === null) return "em_andamento";
  return "outros";
}

// `perMember`: os chamados ABERTOS de cada agente (mesma ordem de `members`). Mais carregados primeiro; quem não tem
// nada aberto vai para `idle` (vira uma linha de texto, não uma barra vazia). `average` = abertos por agente da equipe.
export function stageLoads(members: readonly { id: number; name: string }[], perMember: readonly (readonly { state?: string | null }[])[]): StageLoads {
  const rows: AgentStageLoad[] = members.map((member, position) => {
    const segments: Record<LoadSegment, number> = { em_andamento: 0, atribuido: 0, em_pausa: 0, aguardando_solicitante: 0, outros: 0 };
    const tickets = perMember[position] ?? [];
    for (const ticket of tickets) segments[segmentOf(ticket.state ?? "")] += 1;
    return { id: member.id, name: member.name, total: tickets.length, segments };
  });
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  return {
    busy: rows.filter((row) => row.total > 0).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "pt-BR")),
    idle: rows.filter((row) => row.total === 0).map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    average: members.length === 0 ? 0 : Math.round((total / members.length) * 10) / 10,
  };
}

// ── Precisa de você ─────────────────────────────────────────────────────────────────────────────────────────────────

// Em ordem de gravidade: o primeiro que valer é o motivo do chamado (um sinal por linha).
export type AttentionReason = "prazo_vencido" | "sem_responsavel" | "decisao" | "pausa_longa" | "solicitante_respondeu";
export const ATTENTION_ORDER: readonly AttentionReason[] = ["prazo_vencido", "sem_responsavel", "decisao", "pausa_longa", "solicitante_respondeu"];

export type AttentionTicket = DeadlineInput & {
  id: number;
  state: string;
  priority: string;
  createdAt: string;
  updatedAt: string;
  customerWaiting: boolean;
};

export type AttentionItem = { id: number; reason: AttentionReason; urgent: boolean; waitMs: number };

function since(ticket: AttentionTicket, stepSince: ReadonlyMap<number, Date>): Date {
  return stepSince.get(ticket.id) ?? new Date(ticket.updatedAt || ticket.createdAt);
}

function reasonOf(ticket: AttentionTicket, options: { now: Date; calendar: BusinessCalendar; stepSince: ReadonlyMap<number, Date> }): { reason: AttentionReason; waitMs: number } | null {
  const { now, calendar, stepSince } = options;
  const at = (date: Date) => Math.max(0, now.getTime() - date.getTime());
  if (deadlineBucketOf(ticket, now, calendar) === "vencido") return { reason: "prazo_vencido", waitMs: at(new Date(ticket.deadline as string)) };
  const created = new Date(ticket.createdAt);
  // Autorizado sem ninguém (no fluxo) ou aberto sem responsável fora do fluxo: falta atribuir.
  if (ticket.ownerId === null && (ticket.step === "autorizado" || ticket.step === null)) return { reason: "sem_responsavel", waitMs: at(since(ticket, stepSince)) };
  if (isAwaitingDecision(ticket)) return { reason: "decisao", waitMs: at(created) };
  if (ticket.step === "em_pausa") {
    const paused = since(ticket, stepSince);
    if (businessSecondsBetween(paused, now, calendar) >= businessDaySeconds(calendar)) return { reason: "pausa_longa", waitMs: at(paused) };
  }
  if (ticket.customerWaiting && ticket.ownerId !== null) return { reason: "solicitante_respondeu", waitMs: at(since(ticket, stepSince)) };
  return null;
}

// Todos os chamados que pedem algo do gestor, do mais grave ao menos: motivo, depois urgente, depois o que espera há
// mais tempo. `stepSince`: desde quando cada chamado está na etapa atual (do banco); sem ele, vale `updatedAt`.
export function attentionItems(tickets: readonly AttentionTicket[], options: { now: Date; calendar: BusinessCalendar; stepSince?: ReadonlyMap<number, Date> }): AttentionItem[] {
  const context = { now: options.now, calendar: options.calendar, stepSince: options.stepSince ?? new Map<number, Date>() };
  const rank = (reason: AttentionReason) => ATTENTION_ORDER.indexOf(reason);
  return tickets
    .flatMap((ticket) => {
      const found = reasonOf(ticket, context);
      return found ? [{ id: ticket.id, reason: found.reason, urgent: isUrgentPriority(ticket.priority), waitMs: found.waitMs }] : [];
    })
    .sort((a, b) => rank(a.reason) - rank(b.reason) || Number(b.urgent) - Number(a.urgent) || b.waitMs - a.waitMs || a.id - b.id);
}

// ── Período ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];
export const DEFAULT_PERIOD: Period = 30;

export function parsePeriod(value: string | undefined): Period {
  const days = Number(value);
  return (PERIODS as readonly number[]).includes(days) ? (days as Period) : DEFAULT_PERIOD;
}

export function parseBasis(value: string | undefined): TimeBasis {
  return value === "corrido" ? "corrido" : "uteis";
}

// Rótulo da etapa (para o gráfico e a lista), reaproveitando o do fluxo.
export function stepLabel(step: FlowStep): string {
  return FLOW_STEPS[step].label;
}
