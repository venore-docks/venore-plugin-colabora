import "server-only";
import type { TimeBudget } from "../contracts/types";
import type { ZammadExpandedTicket } from "../contracts/zammad";
import type { BusinessCalendar } from "./business-hours";
import { DEADLINE_FIELD } from "./deadline";
import { ESTIMATE_FIELD, estimateLabel, type EstimateOption } from "./estimate";
import { flowStepOf } from "./flow";
import { listTicketIntervals, type TicketIntervalRow } from "./ticket-store";
import { BUDGET_STEPS, buildTimeBudget, effortFromIntervals } from "./time-budget";

// Tempo e prazo de vários chamados de uma vez (listas: Fila, Início do gestor, página do agente), v1.19.0. Uma leitura
// do banco para todos; o consumo do previsto vem dos intervalos REGISTRADOS (chamado sem registro: consumo
// desconhecido, o prazo segue valendo). Banco fora do ar não derruba a tela.
export async function loadTicketBudgets(
  tickets: readonly ZammadExpandedTicket[],
  options: { calendar: BusinessCalendar; estimates: readonly EstimateOption[]; now: Date },
): Promise<Map<number, TimeBudget>> {
  const { calendar, estimates, now } = options;
  const relevant = tickets.filter((ticket) => {
    const step = flowStepOf(ticket.state);
    return step !== null && BUDGET_STEPS.includes(step);
  });
  const budgets = new Map<number, TimeBudget>();
  if (relevant.length === 0) return budgets;

  const byTicket = new Map<number, TicketIntervalRow[]>();
  try {
    for (const row of await listTicketIntervals(relevant.map((ticket) => ticket.id))) {
      const list = byTicket.get(row.ticketId) ?? [];
      list.push(row);
      byTicket.set(row.ticketId, list);
    }
  } catch {
    console.warn("[colabora] banco dos cronometros indisponivel (tempo e prazo das listas)");
  }

  for (const ticket of relevant) {
    const raw = ticket as unknown as Record<string, unknown>;
    const step = flowStepOf(ticket.state);
    const deadlineValue = raw[DEADLINE_FIELD];
    const budget = buildTimeBudget({
      step,
      estimateKey: raw[ESTIMATE_FIELD],
      estimateLabel: estimateLabel(estimates, raw[ESTIMATE_FIELD]),
      deadline: typeof deadlineValue === "string" && deadlineValue ? deadlineValue : null,
      effort: effortFromIntervals(byTicket.get(ticket.id) ?? [], now, calendar, step),
      now,
      calendar,
    });
    if (budget) budgets.set(ticket.id, budget);
  }
  return budgets;
}
