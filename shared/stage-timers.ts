import type { FlowStepKey, StageTimers, TicketHistoryEntry } from "../contracts/types";
import { FLOW_STEPS, flowStepOf } from "./flow";

// Cronômetro por etapa (v1.15.0). Puro: testado em stage-timers.test.ts.
//
// A fonte é o histórico do Zammad (o mesmo da seção Histórico): cada mudança de estado fecha uma etapa e abre a
// seguinte. O tempo é CORRIDO (relógio). Horas úteis chegam com a etapa 4 do plano (calendário do Zammad).
//
// Quem vê o quê (regra de governança):
//   gestor/admin  todas as etapas e o total do chamado
//   responsável   só as etapas do trabalho dele (WORKER_STEPS: o que ele inicia, pausa, espera e conclui)
//   solicitante   nenhuma (a tela nem pede: `stageTimers` vem null)

// Ordem de exibição: a do fluxo da FEM.
const ORDER: FlowStepKey[] = [
  "novo",
  "em_analise",
  "nao_autorizado",
  "reavaliacao",
  "autorizado",
  "atribuido",
  "em_andamento",
  "em_pausa",
  "aguardando_solicitante",
  "concluido",
];

// Etapas em que o responsável trabalha (WORKER_MOVES de flow.ts).
export const WORKER_STEPS: readonly FlowStepKey[] = ["atribuido", "em_andamento", "em_pausa", "aguardando_solicitante"];

export type StageTimersInput = {
  history: readonly TicketHistoryEntry[];
  createdAt: string;
  // Etapa atual (null = o chamado está fora do fluxo da FEM: sem cronômetro).
  currentStep: FlowStepKey | null;
  // Só Finalizado encerra: depois dele nenhum cronômetro corre.
  closed: boolean;
  now: Date;
  scope: "all" | "own";
};

export function buildStageTimers(input: StageTimersInput): StageTimers | null {
  const { history, createdAt, currentStep, closed, now, scope } = input;
  if (!currentStep) return null;
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return null;

  const changes = history
    .filter((entry) => entry.kind === "state")
    .map((entry) => ({ at: Date.parse(entry.at), from: entry.from, to: entry.to }))
    .filter((entry) => !Number.isNaN(entry.at))
    .sort((a, b) => a.at - b.at);

  // Linha do tempo: abertura (na etapa de origem da 1ª mudança) e cada mudança de estado.
  const initial = changes.length > 0 ? (flowStepOf(changes[0].from) ?? "novo") : currentStep;
  const points: { at: number; step: FlowStepKey | null }[] = [{ at: created, step: initial }, ...changes.map((entry) => ({ at: entry.at, step: flowStepOf(entry.to) }))];

  const seconds = new Map<FlowStepKey, number>();
  let running: FlowStepKey | null = null;
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    if (!point.step) continue;
    const next = points[index + 1];
    const end = next ? next.at : closed ? point.at : now.getTime();
    seconds.set(point.step, (seconds.get(point.step) ?? 0) + Math.max(0, Math.floor((end - point.at) / 1000)));
    if (!next && !closed) running = point.step;
  }

  const visible = (step: FlowStepKey) => scope === "all" || WORKER_STEPS.includes(step);
  const rows = ORDER.filter((step) => visible(step) && ((seconds.get(step) ?? 0) > 0 || step === running)).map((step) => ({
    step,
    label: FLOW_STEPS[step].label,
    seconds: seconds.get(step) ?? 0,
    running: step === running,
  }));
  if (rows.length === 0) return null;

  const total = scope === "all" ? ORDER.reduce((sum, step) => sum + (seconds.get(step) ?? 0), 0) : null;
  return { scope, rows, total };
}

// "1d 02h 15m" / "02h 15m" / "15m 07s": dias, horas e minutos; segundos só quando o relógio corre e passou de 1 min.
export function formatDuration(totalSeconds: number, withSeconds = false): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const two = (value: number) => String(value).padStart(2, "0");
  if (days > 0) return `${days}d ${two(hours)}h ${two(minutes)}m`;
  if (hours > 0) return `${two(hours)}h ${two(minutes)}m${withSeconds ? ` ${two(secs)}s` : ""}`;
  return withSeconds ? `${two(minutes)}m ${two(secs)}s` : `${two(minutes)}m`;
}
