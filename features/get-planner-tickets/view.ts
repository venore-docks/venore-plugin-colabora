import type { ZammadExpandedTicket } from "../../contracts/zammad";
import { DEADLINE_FIELD, deadlineToLocal } from "../../shared/deadline";
import { formatGroupName } from "../../shared/format";
import { describeState } from "../../shared/ticket-state";
import type { PlannerTicketInfo } from "./types";

// Chamado do Zammad → o que o Planner mostra. Puro (testado em view.test.ts).

export const PLANNER_TICKETS_MAX = 200;
const CHUNK = 40;

/** Ids válidos, sem repetição, no máximo PLANNER_TICKETS_MAX. */
export function cleanTicketIds(ids: unknown): number[] {
  if (!Array.isArray(ids)) return [];
  const valid = ids.filter((id): id is number => typeof id === "number" && Number.isInteger(id) && id > 0);
  return [...new Set(valid)].slice(0, PLANNER_TICKETS_MAX);
}

/** Consultas da busca do Zammad para um conjunto de ids (em blocos, para a consulta não crescer sem limite). */
export function idQueries(ids: number[]): string[] {
  const queries: string[] = [];
  for (let index = 0; index < ids.length; index += CHUNK) queries.push(`id:(${ids.slice(index, index + CHUNK).join(" OR ")})`);
  return queries;
}

export function toPlannerTicketInfo(ticket: ZammadExpandedTicket, owner: { email: string | null; name: string } | null, mode: "agent" | "customer"): PlannerTicketInfo {
  const state = describeState(ticket.state ?? "");
  const deadline = deadlineToLocal((ticket as unknown as Record<string, unknown>)[DEADLINE_FIELD]);
  return {
    id: ticket.id,
    number: String(ticket.number),
    title: ticket.title,
    group: formatGroupName(ticket.group),
    state: { label: state.label, step: state.step, closed: state.closed },
    owner: owner?.email ? { email: owner.email.trim().toLowerCase(), name: owner.name } : null,
    deadline: deadline ? deadline.slice(0, 10) : null,
    mode,
  };
}
