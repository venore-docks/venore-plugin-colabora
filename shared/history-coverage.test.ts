import { describe, expect, it } from "vitest";
import { coverageCandidates, needsSync, ticketsToSync, type CoverageTicket } from "./history-coverage";

const NOW = new Date("2026-11-30T12:00:00Z");
const ticket = (id: number, overrides: Partial<CoverageTicket> = {}): CoverageTicket => ({
  id,
  state: "Em andamento",
  group_id: 1,
  owner_id: 5,
  updated_at: "2026-11-29T12:00:00Z",
  ...overrides,
});

describe("precisa registrar o histórico", () => {
  it("sem registro", () => {
    expect(needsSync(ticket(1), undefined)).toBe(true);
  });

  it("registro em dia (nome do estado sem acento/caixa)", () => {
    expect(needsSync(ticket(1, { state: "Atribuído" }), { ticketId: 1, stateName: "atribuido", groupId: 1, agentId: 5 })).toBe(false);
  });

  it("o solicitante finalizou e ninguém abriu o chamado depois", () => {
    expect(needsSync(ticket(1, { state: "Finalizado" }), { ticketId: 1, stateName: "Concluído", groupId: 1, agentId: 5 })).toBe(true);
  });

  it("mudou de setor ou de responsável; responsável não informado não compara", () => {
    expect(needsSync(ticket(1), { ticketId: 1, stateName: "Em andamento", groupId: 2, agentId: 5 })).toBe(true);
    expect(needsSync(ticket(1), { ticketId: 1, stateName: "Em andamento", groupId: 1, agentId: 7 })).toBe(true);
    expect(needsSync(ticket(1), { ticketId: 1, stateName: "Em andamento", groupId: 1, agentId: null })).toBe(false);
  });
});

describe("candidatos e ordem", () => {
  it("abertos dos setores escolhidos e encerrados dos últimos 90 dias, sem repetir", () => {
    const list = [
      ticket(1),
      ticket(1),
      ticket(2, { group_id: 9 }),
      ticket(3, { state: "Finalizado", updated_at: "2026-11-01T12:00:00Z" }),
      ticket(4, { state: "Finalizado", updated_at: "2026-08-01T12:00:00Z" }),
    ];
    expect(coverageCandidates(list, [1], NOW).map((item) => item.id)).toEqual([1, 3]);
  });

  it("os desatualizados, abertos primeiro", () => {
    const closed = ticket(1, { state: "Finalizado", updated_at: "2026-11-30T10:00:00Z" });
    const open = ticket(2, { updated_at: "2026-11-01T10:00:00Z" });
    const fine = ticket(3);
    const result = ticketsToSync([closed, open, fine], [{ ticketId: 3, stateName: "Em andamento", groupId: 1, agentId: 5 }]);
    expect(result.map((item) => item.id)).toEqual([2, 1]);
  });
});
