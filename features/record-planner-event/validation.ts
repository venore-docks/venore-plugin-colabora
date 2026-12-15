// Evento do Planner vindo do barrel. Puro (testado em validation.test.ts).

export const PLANNER_EVENT_MAX = 300;

export function cleanPlannerEvent(input: { ticketId?: unknown; text?: unknown } | null | undefined): { ticketId: number; text: string } | null {
  if (!input || typeof input.ticketId !== "number" || !Number.isInteger(input.ticketId) || input.ticketId <= 0) return null;
  if (typeof input.text !== "string") return null;
  const text = input.text.replace(/\s+/g, " ").trim().slice(0, PLANNER_EVENT_MAX);
  return text ? { ticketId: input.ticketId, text } : null;
}
