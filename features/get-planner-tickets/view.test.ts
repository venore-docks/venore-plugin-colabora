import { describe, expect, it } from "vitest";
import type { ZammadExpandedTicket } from "../../contracts/zammad";
import { PLANNER_TICKETS_MAX, cleanTicketIds, idQueries, toPlannerTicketInfo } from "./view";

function ticket(extra: Record<string, unknown> = {}): ZammadExpandedTicket {
  return {
    id: 7,
    number: "37203",
    title: "Trocar lâmpadas",
    group: "Manutenção",
    state: "Em pausa",
    state_id: 9,
    group_id: 3,
    priority_id: 2,
    owner_id: 12,
    customer_id: 30,
    created_at: "2026-12-01T12:00:00Z",
    updated_at: "2026-12-02T12:00:00Z",
    ...extra,
  } as ZammadExpandedTicket;
}

describe("cleanTicketIds", () => {
  it("fica só com inteiros positivos, sem repetir", () => {
    expect(cleanTicketIds([3, 3, "4", -1, 0, 2.5, null, 9])).toEqual([3, 9]);
    expect(cleanTicketIds("3")).toEqual([]);
  });

  it("corta no limite", () => {
    expect(cleanTicketIds(Array.from({ length: PLANNER_TICKETS_MAX + 50 }, (_, index) => index + 1))).toHaveLength(PLANNER_TICKETS_MAX);
  });
});

describe("idQueries", () => {
  it("monta uma consulta por bloco de ids", () => {
    expect(idQueries([1, 2, 3])).toEqual(["id:(1 OR 2 OR 3)"]);
    expect(idQueries(Array.from({ length: 85 }, (_, index) => index + 1))).toHaveLength(3);
    expect(idQueries([])).toEqual([]);
  });
});

describe("toPlannerTicketInfo", () => {
  it("traz estado do fluxo, responsável e o prazo como dia de São Paulo", () => {
    // 01:30 UTC do dia 10 ainda é dia 9 em São Paulo.
    const info = toPlannerTicketInfo(ticket({ prazo_entrega: "2026-12-10T01:30:00.000Z" }), { email: " Ana@FEM.org ", name: "Ana" }, "agent");
    expect(info).toMatchObject({
      id: 7,
      number: "37203",
      title: "Trocar lâmpadas",
      state: { label: "Em pausa", step: "em_pausa", closed: false },
      owner: { email: "ana@fem.org", name: "Ana" },
      deadline: "2026-12-09",
      mode: "agent",
    });
  });

  it("sem responsável e sem prazo: null; Finalizado encerra", () => {
    const info = toPlannerTicketInfo(ticket({ state: "Finalizado", owner_id: 1 }), null, "customer");
    expect(info.owner).toBeNull();
    expect(info.deadline).toBeNull();
    expect(info.state.closed).toBe(true);
    expect(info.mode).toBe("customer");
  });

  it("responsável sem e-mail não vira pessoa (o Planner casa pelo e-mail)", () => {
    expect(toPlannerTicketInfo(ticket(), { email: null, name: "Sem e-mail" }, "agent").owner).toBeNull();
  });
});
