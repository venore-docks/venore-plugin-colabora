import type { FlowStepKey, TicketHistoryEntry, TimeBudget } from "../contracts/types";
import { businessDaySeconds, businessSecondsBetween, type BusinessCalendar } from "./business-hours";
import { estimateSeconds } from "./estimate";
import { flowStepOf } from "./flow";
import { DEADLINE_STEPS, SOON_BUSINESS_DAYS } from "./manager-insights";

// Tempo e prazo (v1.19.0). Puro (roda no servidor e no navegador): testado em time-budget.test.ts.
//
//   tempo previsto   esforço definido pelo gestor; o consumo é o tempo em Em andamento, em HORAS ÚTEIS (o previsto é
//                    contado em dias úteis do calendário: 1d = a jornada de um dia útil). Pausa e espera não consomem.
//   prazo de entrega compromisso do setor; conta em horas úteis até vencer e, vencido, mostra há quanto tempo (corrido).
//   em risco         o trabalho que falta (previsto − consumido) não cabe nas horas úteis até o prazo.
//
// O servidor mede até `measuredAt` (`buildTimeBudget`); a tela soma só o que passou desde então (`liveBudget`), conta
// barata o bastante para rodar a cada segundo em cada linha.

// Só nas etapas de atendimento (as mesmas do prazo no Início do gestor): antes de atribuir não há compromisso, e em
// Concluído o trabalho já foi entregue.
export const BUDGET_STEPS: readonly FlowStepKey[] = DEADLINE_STEPS;
// Consumo do previsto: amarelo a partir de 80%, vermelho acima de 100%.
export const EFFORT_WARNING_RATIO = 0.8;

export type Effort = { usedS: number; stepSince: string | null };

// Do histórico do Zammad (tela do chamado): soma os trechos em Em andamento e acha o início da etapa atual.
export function effortFromHistory(input: {
  history: readonly TicketHistoryEntry[];
  createdAt: string;
  currentStep: FlowStepKey | null;
  now: Date;
  calendar: BusinessCalendar;
}): Effort {
  const { history, createdAt, currentStep, now, calendar } = input;
  const changes = history
    .filter((entry) => entry.kind === "state")
    .map((entry) => ({ at: Date.parse(entry.at), from: entry.from, to: entry.to }))
    .filter((entry) => !Number.isNaN(entry.at))
    .sort((a, b) => a.at - b.at);
  const created = Date.parse(createdAt);
  const initial = changes.length > 0 ? (flowStepOf(changes[0].from) ?? "novo") : currentStep;
  const points = [{ at: Number.isNaN(created) ? now.getTime() : created, step: initial }, ...changes.map((entry) => ({ at: entry.at, step: flowStepOf(entry.to) }))];

  let usedS = 0;
  points.forEach((point, index) => {
    if (point.step !== "em_andamento") return;
    const end = points[index + 1]?.at ?? now.getTime();
    usedS += businessSecondsBetween(new Date(point.at), new Date(end), calendar);
  });
  const last = points[points.length - 1];
  return { usedS, stepSince: new Date(last.at).toISOString() };
}

export type EffortInterval = { stateName: string; startedAt: Date; endedAt: Date | null; uteisS: number | null };

// Dos intervalos registrados no banco (listas): os fechados já guardam o tempo útil; o aberto é a etapa atual.
// null = o chamado não tem registro (consumo desconhecido). Registro atrasado (a etapa aberta no banco não é a atual do
// Zammad, `currentStep`): o início da etapa fica desconhecido.
export function effortFromIntervals(rows: readonly EffortInterval[], now: Date, calendar: BusinessCalendar, currentStep?: FlowStepKey | null): Effort | null {
  if (rows.length === 0) return null;
  let usedS = 0;
  let stepSince: string | null = null;
  for (const row of rows) {
    const current = row.endedAt === null && (currentStep === undefined || flowStepOf(row.stateName) === currentStep);
    if (current) stepSince = row.startedAt.toISOString();
    // O aberto desatualizado não se sabe quando terminou: fica de fora até o próximo registro.
    if (flowStepOf(row.stateName) !== "em_andamento" || (row.endedAt === null && !current)) continue;
    usedS += row.endedAt !== null && row.uteisS !== null ? row.uteisS : businessSecondsBetween(row.startedAt, row.endedAt ?? now, calendar);
  }
  return { usedS, stepSince };
}

export function buildTimeBudget(input: {
  step: FlowStepKey | null;
  estimateKey: unknown;
  estimateLabel: string | null;
  deadline: string | null;
  effort: Effort | null;
  now: Date;
  calendar: BusinessCalendar;
}): TimeBudget | null {
  const { step, estimateKey, estimateLabel, deadline, effort, now, calendar } = input;
  if (!step || !BUDGET_STEPS.includes(step)) return null;
  const estimateS = typeof estimateKey === "string" && estimateKey.trim() !== "" ? estimateSeconds(estimateKey, businessDaySeconds(calendar)) : null;
  const due = deadline ? Date.parse(deadline) : Number.NaN;
  const hasDeadline = !Number.isNaN(due);
  return {
    measuredAt: now.toISOString(),
    step,
    stepSince: effort?.stepSince ?? null,
    estimateS,
    estimateLabel: estimateS === null ? null : estimateLabel,
    usedS: effort?.usedS ?? null,
    deadline: hasDeadline ? new Date(due).toISOString() : null,
    deadlineLeftS: hasDeadline ? businessSecondsBetween(now, new Date(due), calendar) : null,
  };
}

export type EffortTone = "ok" | "warning" | "over";
export type DeadlineTone = "ok" | "soon" | "overdue";

export type BudgetStatus = {
  effort: { usedS: number; estimateS: number; ratio: number; tone: EffortTone; overS: number; running: boolean } | null;
  // Consumo sem previsto definido (mostra só o tempo trabalhado).
  usedS: number | null;
  deadline: { iso: string; tone: DeadlineTone; leftS: number; overdueMs: number } | null;
  risk: boolean;
  // Há quanto tempo (corrido) o chamado está na etapa atual.
  stepElapsedMs: number | null;
  // O sinal mais grave, para ordenar e contar: vencido > acima do previsto > em risco > vence em breve > ok.
  level: "overdue" | "over" | "risk" | "soon" | "warning" | "ok";
};

export function liveBudget(budget: TimeBudget, calendar: BusinessCalendar, now: Date): BudgetStatus {
  const measured = new Date(budget.measuredAt);
  const extra = businessSecondsBetween(measured, now, calendar);
  const running = budget.step === "em_andamento";
  const usedS = budget.usedS === null ? null : budget.usedS + (running ? extra : 0);

  let effort: BudgetStatus["effort"] = null;
  if (budget.estimateS !== null && budget.estimateS > 0 && usedS !== null) {
    const ratio = usedS / budget.estimateS;
    effort = {
      usedS,
      estimateS: budget.estimateS,
      ratio,
      tone: ratio > 1 ? "over" : ratio >= EFFORT_WARNING_RATIO ? "warning" : "ok",
      overS: Math.max(0, usedS - budget.estimateS),
      running,
    };
  }

  let deadline: BudgetStatus["deadline"] = null;
  if (budget.deadline !== null) {
    const due = Date.parse(budget.deadline);
    if (now.getTime() >= due) {
      deadline = { iso: budget.deadline, tone: "overdue", leftS: 0, overdueMs: now.getTime() - due };
    } else {
      const leftS = Math.max(0, (budget.deadlineLeftS ?? 0) - extra);
      deadline = { iso: budget.deadline, tone: leftS <= SOON_BUSINESS_DAYS * businessDaySeconds(calendar) ? "soon" : "ok", leftS, overdueMs: 0 };
    }
  }

  const remainingWork = effort ? effort.estimateS - effort.usedS : 0;
  const risk = effort !== null && deadline !== null && deadline.tone !== "overdue" && remainingWork > 0 && remainingWork > deadline.leftS;
  const stepElapsedMs = budget.stepSince ? Math.max(0, now.getTime() - Date.parse(budget.stepSince)) : null;
  const level: BudgetStatus["level"] =
    deadline?.tone === "overdue"
      ? "overdue"
      : effort?.tone === "over"
        ? "over"
        : risk
          ? "risk"
          : deadline?.tone === "soon"
            ? "soon"
            : effort?.tone === "warning"
              ? "warning"
              : "ok";
  return { effort, usedS, deadline, risk, stepElapsedMs, level };
}

// "2d 03h" / "03h 12m" / "12m" com o dia = a jornada útil do calendário (para durações em horas úteis).
export function formatBusinessDuration(seconds: number, daySeconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const day = Math.max(3600, daySeconds);
  const days = Math.floor(safe / day);
  const hours = Math.floor((safe % day) / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const two = (value: number) => String(value).padStart(2, "0");
  if (days > 0) return hours > 0 ? `${days}d ${two(hours)}h` : `${days}d`;
  if (hours > 0) return `${two(hours)}h ${two(minutes)}m`;
  return `${minutes}m`;
}

// Contagem dos sinais de uma lista de chamados (Agora no setor, resumo de um agente).
export type BudgetCounts = { overdue: number; over: number; risk: number };

export function countSignals(statuses: readonly BudgetStatus[]): BudgetCounts {
  return {
    overdue: statuses.filter((status) => status.deadline?.tone === "overdue").length,
    over: statuses.filter((status) => status.effort?.tone === "over").length,
    risk: statuses.filter((status) => status.risk).length,
  };
}
