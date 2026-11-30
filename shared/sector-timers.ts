import type { FlowStepKey } from "../contracts/types";
import { businessSecondsBetween, type BusinessCalendar } from "./business-hours";
import { FLOW_STEPS, flowStepOf } from "./flow";

// Tempo por etapa de um SETOR, a partir dos intervalos registrados (v1.16.0). Puro: testado em sector-timers.test.ts.
//
//   por etapa      quantos chamados passaram, tempo médio por chamado, o maior e o total
//   por agente     tempo em Em andamento (o trabalho de fato) e quantos chamados
//   mais demorados as etapas em curso há mais tempo (o que está parado agora)
//
// O tempo pode ser ÚTIL (calendário do Zammad, o padrão: é o que vale para prazo) ou CORRIDO (relógio). Intervalo
// fechado usa o valor gravado; o aberto (estado atual) é calculado até `now`.

export type TimeBasis = "uteis" | "corrido";

export type IntervalRow = {
  ticketId: number;
  stateName: string;
  groupId: number | null;
  agentId: number | null;
  startedAt: Date;
  endedAt: Date | null;
  corridoS: number | null;
  uteisS: number | null;
};

export type StepStat = { step: FlowStepKey; label: string; tickets: number; averageS: number; maxS: number; totalS: number };
export type AgentStat = { agentId: number; tickets: number; workS: number };
export type SlowTicket = { ticketId: number; step: FlowStepKey; label: string; seconds: number };
export type SectorTimers = { tickets: number; steps: StepStat[]; agents: AgentStat[]; slowest: SlowTicket[] };

// Ordem de exibição: a do fluxo.
const ORDER: FlowStepKey[] = ["novo", "em_analise", "nao_autorizado", "reavaliacao", "autorizado", "atribuido", "em_andamento", "em_pausa", "aguardando_solicitante", "concluido"];
const QUEUE_OWNER_ID = 1;

export function intervalSeconds(row: IntervalRow, basis: TimeBasis, now: Date, calendar: BusinessCalendar): number {
  if (row.endedAt) {
    const stored = basis === "uteis" ? row.uteisS : row.corridoS;
    if (stored !== null) return stored;
  }
  const end = row.endedAt ?? now;
  return basis === "uteis" ? businessSecondsBetween(row.startedAt, end, calendar) : Math.max(0, Math.floor((end.getTime() - row.startedAt.getTime()) / 1000));
}

export function aggregateSectorTimers(rows: readonly IntervalRow[], options: { now: Date; calendar: BusinessCalendar; basis: TimeBasis; since: Date; slowest?: number }): SectorTimers {
  const { now, calendar, basis, since } = options;
  const inWindow = rows.filter((row) => row.endedAt === null || row.endedAt.getTime() >= since.getTime());

  const perTicketStep = new Map<string, { ticketId: number; step: FlowStepKey; seconds: number }>();
  const agents = new Map<number, { tickets: Set<number>; workS: number }>();
  const slowest: SlowTicket[] = [];
  const tickets = new Set<number>();

  for (const row of inWindow) {
    const step = flowStepOf(row.stateName);
    if (!step || step === "finalizado") continue;
    const seconds = intervalSeconds(row, basis, now, calendar);
    tickets.add(row.ticketId);
    const key = `${row.ticketId}:${step}`;
    const entry = perTicketStep.get(key) ?? { ticketId: row.ticketId, step, seconds: 0 };
    entry.seconds += seconds;
    perTicketStep.set(key, entry);
    if (step === "em_andamento" && row.agentId && row.agentId !== QUEUE_OWNER_ID) {
      const agent = agents.get(row.agentId) ?? { tickets: new Set<number>(), workS: 0 };
      agent.tickets.add(row.ticketId);
      agent.workS += seconds;
      agents.set(row.agentId, agent);
    }
    if (row.endedAt === null) slowest.push({ ticketId: row.ticketId, step, label: FLOW_STEPS[step].label, seconds });
  }

  const byStep = new Map<FlowStepKey, number[]>();
  for (const entry of perTicketStep.values()) byStep.set(entry.step, [...(byStep.get(entry.step) ?? []), entry.seconds]);
  const steps: StepStat[] = ORDER.flatMap((step) => {
    const list = byStep.get(step);
    if (!list || list.length === 0) return [];
    const total = list.reduce((sum, value) => sum + value, 0);
    return [{ step, label: FLOW_STEPS[step].label, tickets: list.length, averageS: Math.round(total / list.length), maxS: Math.max(...list), totalS: total }];
  });

  return {
    tickets: tickets.size,
    steps,
    agents: [...agents.entries()].map(([agentId, value]) => ({ agentId, tickets: value.tickets.size, workS: value.workS })).sort((a, b) => b.workS - a.workS),
    slowest: slowest.sort((a, b) => b.seconds - a.seconds).slice(0, options.slowest ?? 5),
  };
}
