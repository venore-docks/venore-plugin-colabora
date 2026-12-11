import { describe, expect, it } from "vitest";
import { nameTickets, plainTicketsOf, ticketIdsOf, type TicketNames } from "./ticket-names";

const names: TicketNames = {
  states: new Map([
    [1, "Novo"],
    [4, "Finalizado"],
  ]),
  priorities: new Map([[2, "2 normal"]]),
  groups: new Map([
    [2, "Tecnologia"],
    [14, "Recursos Humanos::Benefícios"],
  ]),
};

function plain(id: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    number: `37${id}`,
    title: `Chamado ${id}`,
    state_id: 1,
    group_id: 2,
    priority_id: 2,
    owner_id: 5,
    customer_id: 9,
    created_at: "2026-12-01T12:00:00.000Z",
    updated_at: "2026-12-02T12:00:00.000Z",
    ...extra,
  };
}

describe("nameTickets", () => {
  it("põe os nomes de estado, setor e prioridade a partir dos ids", () => {
    const out = nameTickets([plain(1), plain(2, { state_id: 4, group_id: 14 })], names);
    expect(out?.map((ticket) => [ticket.id, ticket.state, ticket.group, ticket.priority])).toEqual([
      [1, "Novo", "Tecnologia", "2 normal"],
      [2, "Finalizado", "Recursos Humanos::Benefícios", "2 normal"],
    ]);
  });

  it("mantém os outros campos do chamado (campos próprios, datas, responsável)", () => {
    const [ticket] = nameTickets([plain(1, { resolvido_na_abertura: true, prazo_entrega: "2026-12-20T12:00:00.000Z", close_at: null })], names) ?? [];
    expect(ticket).toMatchObject({ owner_id: 5, customer_id: 9, resolvido_na_abertura: true, prazo_entrega: "2026-12-20T12:00:00.000Z", updated_at: "2026-12-02T12:00:00.000Z" });
  });

  it("número vem sempre como texto", () => {
    expect(nameTickets([plain(1, { number: 37001 })], names)?.[0].number).toBe("37001");
  });

  it("aceita o formato com assets e respeita a ordem da busca", () => {
    const data = { tickets: [2, 1], tickets_count: 2, assets: { Ticket: { "1": plain(1), "2": plain(2) }, User: {} } };
    expect(nameTickets(data, names)?.map((ticket) => ticket.id)).toEqual([2, 1]);
  });

  it("busca vazia continua vazia, nos dois formatos", () => {
    expect(nameTickets([], names)).toEqual([]);
    expect(nameTickets({ tickets: [], tickets_count: 0, assets: {} }, names)).toEqual([]);
  });

  it("id fora do catálogo: null (quem chama refaz a busca com expand)", () => {
    expect(nameTickets([plain(1), plain(2, { state_id: 99 })], names)).toBeNull();
    expect(nameTickets([plain(1, { group_id: 99 })], names)).toBeNull();
    expect(nameTickets([plain(1, { priority_id: 99 })], names)).toBeNull();
  });

  it("formato inesperado: null", () => {
    expect(nameTickets(null, names)).toBeNull();
    expect(nameTickets("erro", names)).toBeNull();
    expect(nameTickets([1, 2], names)).toBeNull();
    expect(nameTickets([plain(1, { state_id: undefined })], names)).toBeNull();
    expect(nameTickets([plain(1, { updated_at: undefined })], names)).toBeNull();
    expect(nameTickets({ tickets: [1], assets: { Ticket: {} } }, names)).toBeNull();
  });
});

describe("plainTicketsOf e ticketIdsOf", () => {
  it("lista: devolve como veio", () => {
    expect(plainTicketsOf([plain(1)])).toHaveLength(1);
    expect(ticketIdsOf([plain(3), plain(1)])).toEqual([3, 1]);
  });

  it("formato com assets: os ids bastam, mesmo sem os chamados", () => {
    expect(ticketIdsOf({ tickets: [7, 8], tickets_count: 2 })).toEqual([7, 8]);
  });

  it("formato inesperado: null", () => {
    expect(ticketIdsOf(null)).toBeNull();
    expect(ticketIdsOf([{ number: "1" }])).toBeNull();
    expect(plainTicketsOf({ error: "x" })).toBeNull();
  });
});
