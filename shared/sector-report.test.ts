import { describe, expect, it } from "vitest";
import { FALLBACK_CALENDAR } from "./business-hours";
import { buildSectorReport, isDirectorRoleName, rankReportRows, type ReportTicket } from "./sector-report";

// Segunda-feira, 30/11/2026, 12h em Brasília.
const NOW = new Date("2026-11-30T15:00:00Z");
const options = { now: NOW, days: 30, basis: "corrido" as const, calendar: FALLBACK_CALENDAR };

let nextId = 1;
function ticket(group_id: number, state: string, extra: Record<string, unknown> = {}): ReportTicket {
  return { id: nextId++, group_id, state, owner_id: 5, created_at: "2026-11-20T12:00:00Z", updated_at: "2026-11-25T12:00:00Z", ...extra } as ReportTicket;
}

const groups = [
  { id: 1, name: "TI" },
  { id: 2, name: "TI::Suporte" },
  { id: 3, name: "RH" },
];

describe("papel do Diretor Geral", () => {
  it("reconhece pelo nome, sem caixa e sem espaços sobrando", () => {
    expect(isDirectorRoleName("Diretor Geral")).toBe(true);
    expect(isDirectorRoleName("  diretora  geral ")).toBe(true);
    expect(isDirectorRoleName("TI - Administrador")).toBe(false);
    expect(isDirectorRoleName("Diretor Geral Adjunto")).toBe(false);
    expect(isDirectorRoleName(null)).toBe(false);
  });
});

describe("relatório dos setores", () => {
  const tickets = [
    ticket(1, "Novo", { owner_id: 1 }),
    ticket(2, "Em andamento", { prazo_entrega: "2026-11-29T12:00:00Z" }),
    ticket(2, "Aguardando solicitante"),
    ticket(3, "Em pausa"),
    ticket(2, "Finalizado", { created_at: "2026-11-24T12:00:00Z", close_at: "2026-11-26T12:00:00Z" }),
    // finalizado antes da janela: não conta em finalizados nem em abertos
    ticket(3, "Finalizado", { created_at: "2026-09-01T12:00:00Z", close_at: "2026-09-02T12:00:00Z", updated_at: "2026-09-02T12:00:00Z" }),
  ];
  const report = buildSectorReport(groups, tickets, options);
  const area = (key: string) => report.areas.find((row) => row.key === key)!;

  it("soma o setor principal com os subsetores", () => {
    const ti = area("TI");
    expect(ti.groupIds.sort()).toEqual([1, 2]);
    expect(ti.open).toBe(3);
    expect(ti.inDecision).toBe(1);
    expect(ti.unassigned).toBe(1);
    expect(ti.inService).toBe(1);
    expect(ti.withRequester).toBe(1);
    expect(ti.overdue).toBe(1);
    expect(ti.finished).toBe(1);
    // aberto em 24/11 12h, finalizado em 26/11 12h
    expect(ti.leadTimeS).toBe(2 * 24 * 3600);
  });

  it("conta entrada e finalização só na janela", () => {
    expect(area("RH").open).toBe(1);
    expect(area("RH").finished).toBe(0);
    expect(area("RH").entered).toBe(1);
    expect(report.total.open).toBe(4);
  });

  it("detalha os subsetores e lista o setor vazio com zeros", () => {
    expect(report.children.TI.map((row) => row.label)).toEqual(["TI", "Suporte"]);
    const empty = buildSectorReport(groups, [], options);
    expect(empty.areas.every((row) => row.open === 0 && row.leadTimeS === null)).toBe(true);
  });

  it("põe no topo o setor com mais prazos vencidos", () => {
    expect(rankReportRows(report.areas)[0]?.key).toBe("TI");
  });
});
