import type { ZammadExpandedTicket } from "../contracts/zammad";

// Nomes de estado, prioridade e setor a partir dos IDS do chamado. Puro: testado em ticket-names.test.ts.
//
// Por que existe: `tickets/search?expand=true` faz o Zammad resolver, chamado a chamado, o nome de TODA associação
// (medido na FEM em 2026-12-11: 100 chamados em ~1,1 s sem `expand` contra ~3,1 s com; seis buscas juntas, 1,7 s contra
// 5–14 s). O plugin só usa três desses nomes (`state`, `group`, `priority`), e os três estão em catálogos que ele já
// guarda em memória (shared/ticket-catalog.ts). Então a busca vai SEM `expand` e os nomes são postos aqui.
//
// Tudo ou nada: se a resposta não tem o formato esperado, ou algum id não está no catálogo (estado ou setor criado há
// pouco), devolve `null` e quem chamou refaz a busca com `expand` — nunca um chamado com nome errado ou vazio.
export type TicketNames = {
  states: ReadonlyMap<number, string>;
  priorities: ReadonlyMap<number, string>;
  groups: ReadonlyMap<number, string>;
};

type Plain = Record<string, unknown>;

function isPlain(value: unknown): value is Plain {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// A busca sem `expand` responde de dois jeitos, conforme a versão do Zammad: a lista dos chamados (só com ids nas
// associações) ou `{ tickets: [ids], assets: { Ticket: { id: chamado } } }`. Os dois viram a lista, na ordem da busca.
export function plainTicketsOf(data: unknown): Plain[] | null {
  if (Array.isArray(data)) return data.every(isPlain) ? data : null;
  if (!isPlain(data) || !Array.isArray(data.tickets)) return null;
  const byId = isPlain(data.assets) && isPlain(data.assets.Ticket) ? data.assets.Ticket : {};
  const out: Plain[] = [];
  for (const id of data.tickets) {
    const ticket = byId[String(id)];
    if (!isPlain(ticket)) return null;
    out.push(ticket);
  }
  return out;
}

// Só os ids, para quem não precisa de mais nada (chamados com a tag de teste).
export function ticketIdsOf(data: unknown): number[] | null {
  if (isPlain(data) && Array.isArray(data.tickets) && data.tickets.every((id) => Number.isInteger(id))) return data.tickets as number[];
  const tickets = plainTicketsOf(data);
  if (!tickets || !tickets.every((ticket) => Number.isInteger(ticket.id))) return null;
  return tickets.map((ticket) => ticket.id as number);
}

function hasShape(ticket: Plain): boolean {
  return (
    Number.isInteger(ticket.id) &&
    (typeof ticket.number === "string" || typeof ticket.number === "number") &&
    typeof ticket.title === "string" &&
    Number.isInteger(ticket.state_id) &&
    Number.isInteger(ticket.group_id) &&
    Number.isInteger(ticket.priority_id) &&
    Number.isInteger(ticket.customer_id) &&
    typeof ticket.created_at === "string" &&
    typeof ticket.updated_at === "string"
  );
}

export function nameTickets(data: unknown, names: TicketNames): ZammadExpandedTicket[] | null {
  const tickets = plainTicketsOf(data);
  if (!tickets) return null;
  const out: ZammadExpandedTicket[] = [];
  for (const ticket of tickets) {
    if (!hasShape(ticket)) return null;
    const state = names.states.get(ticket.state_id as number);
    const group = names.groups.get(ticket.group_id as number);
    const priority = names.priorities.get(ticket.priority_id as number);
    if (state === undefined || group === undefined || priority === undefined) return null;
    out.push({ ...ticket, number: String(ticket.number), state, group, priority } as unknown as ZammadExpandedTicket);
  }
  return out;
}
