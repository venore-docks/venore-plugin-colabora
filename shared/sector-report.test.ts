import { describe, expect, it } from "vitest";
import { FALLBACK_CALENDAR } from "./business-hours";
import { attentionRows, buildSectorReport, countNoun, verdictText, isDirectorRoleName, pauseReasonCounts, rankReportRows, reportFlow, type ReportTicket } from "./sector-report";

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

describe("tendência, atenção, série e pausas", () => {
  const finished = (group: number, created: string, closed: string) => ticket(group, "Finalizado", { created_at: created, close_at: closed, updated_at: closed });

  it("calcula o tempo até finalizar da janela anterior, separado da atual", () => {
    const tickets = [
      finished(1, "2026-11-24T12:00:00Z", "2026-11-26T12:00:00Z"), // atual: 2 dias
      finished(1, "2026-10-10T12:00:00Z", "2026-10-15T12:00:00Z"), // 30 dias antes (de 31/10 a 30/11 é a atual; antes: 1/10 a 31/10): 5 dias
      finished(1, "2026-08-01T12:00:00Z", "2026-08-02T12:00:00Z"), // fora das duas janelas
    ];
    const row = buildSectorReport(groups, tickets, options).areas.find((item) => item.key === "TI")!;
    expect(row.leadTimeS).toBe(2 * 24 * 3600);
    expect(row.previousLeadTimeS).toBe(5 * 24 * 3600);
  });

  it("sem finalizados na janela anterior a tendência é nula", () => {
    const row = buildSectorReport(groups, [ticket(1, "Novo")], options).areas.find((item) => item.key === "TI")!;
    expect(row.previousLeadTimeS).toBeNull();
  });

  it("aponta os setores com prazo vencido; sem nenhum, os sem responsável", () => {
    const overdue = buildSectorReport(groups, [ticket(1, "Em andamento", { prazo_entrega: "2026-11-29T12:00:00Z" }), ticket(3, "Novo", { owner_id: 1 })], options);
    expect(attentionRows(rankReportRows(overdue.areas)).map((row) => row.key)).toEqual(["TI"]);
    const unassigned = buildSectorReport(groups, [ticket(3, "Novo", { owner_id: 1 })], options);
    expect(attentionRows(rankReportRows(unassigned.areas)).map((row) => row.key)).toEqual(["RH"]);
    expect(attentionRows(rankReportRows(buildSectorReport(groups, [], options).areas))).toEqual([]);
  });

  it("monta a série de entrada e saída do conjunto", () => {
    const tickets = [ticket(1, "Novo", { created_at: "2026-11-28T12:00:00Z" }), finished(1, "2026-11-24T12:00:00Z", "2026-11-26T12:00:00Z")];
    const flow = reportFlow(tickets, { now: NOW, days: 7, timezone: "America/Sao_Paulo" });
    expect(flow.granularity).toBe("dia");
    expect(flow.entered).toBe(2);
    expect(flow.finished).toBe(1);
  });

  it("conta só as pausas em curso, por motivo, mais comum primeiro", () => {
    const at = new Date("2026-11-25T12:00:00Z");
    const rows = [
      { stateName: "Em pausa", endedAt: null, motivoPausa: "compra" },
      { stateName: "Em pausa", endedAt: null, motivoPausa: "compra" },
      { stateName: "Em pausa", endedAt: null, motivoPausa: "urgencia" },
      { stateName: "Em pausa", endedAt: null, motivoPausa: null },
      { stateName: "Em pausa", endedAt: at, motivoPausa: "compra" }, // já terminou
      { stateName: "Em andamento", endedAt: null, motivoPausa: null },
    ];
    expect(pauseReasonCounts(rows)).toEqual([
      { reason: "compra", count: 2 },
      { reason: "", count: 1 },
      { reason: "urgencia", count: 1 },
    ]);
  });
});

describe("frase que resume a tela", () => {
  const row = (label: string, overdue: number) => ({ label, overdue });

  it("nenhum problema", () => {
    expect(verdictText({ overdue: 0, unassigned: 0 }, [], "setor")).toBe("Nenhum prazo vencido nem chamado sem responsável.");
  });
  it("sem vencidos, mas com chamados sem responsável (um e vários)", () => {
    expect(verdictText({ overdue: 0, unassigned: 1 }, [], "setor")).toBe("1 chamado está sem responsável, sem nenhum prazo vencido.");
    expect(verdictText({ overdue: 0, unassigned: 4 }, [], "setor")).toBe("4 chamados estão sem responsável, sem nenhum prazo vencido.");
  });
  it("um só vencido: o único prazo vencido está no setor", () => {
    expect(verdictText({ overdue: 1, unassigned: 0 }, [row("Suporte", 1)], "subsetor")).toBe("O único prazo vencido está em Suporte.");
  });
  it("vários vencidos em um setor só", () => {
    expect(verdictText({ overdue: 5, unassigned: 0 }, [row("Manutenção", 5)], "setor")).toBe("Os 5 prazos vencidos estão em Manutenção.");
    expect(verdictText({ overdue: 7, unassigned: 0 }, [row("Manutenção", 5)], "setor")).toBe("Manutenção concentra 5 dos 7 prazos vencidos.");
  });
  it("vários setores: plural correto (setores, subsetores)", () => {
    expect(verdictText({ overdue: 32, unassigned: 0 }, [row("A", 14), row("B", 7)], "setor")).toBe("2 setores concentram 21 dos 32 prazos vencidos.");
    expect(verdictText({ overdue: 9, unassigned: 0 }, [row("A", 4), row("B", 3), row("C", 1)], "subsetor")).toBe("3 subsetores concentram 8 dos 9 prazos vencidos.");
  });
  it("plural de contagens", () => {
    expect(countNoun(1, "vencido", "vencidos")).toBe("1 vencido");
    expect(countNoun(0, "vencido", "vencidos")).toBe("0 vencidos");
    expect(countNoun(2, "vencido", "vencidos")).toBe("2 vencidos");
  });
});

describe("linha do setor pai nos subsetores", () => {
  const family = [{ id: 1, name: "Tecnologia" }, { id: 2, name: "Tecnologia::Suporte" }, { id: 3, name: "Tecnologia::Sistemas" }];

  it("some quando o pai não recebeu chamado (zerada)", () => {
    const report = buildSectorReport(family, [ticket(2, "Novo")], options);
    expect(report.children.Tecnologia.map((row) => row.label)).toEqual(["Sistemas", "Suporte"]);
  });
  it("fica quando o pai tem chamados", () => {
    const report = buildSectorReport(family, [ticket(1, "Novo"), ticket(2, "Novo")], options);
    expect(report.children.Tecnologia.map((row) => row.label)).toEqual(["Tecnologia", "Sistemas", "Suporte"]);
  });
  it("o pai zerado continua somando no setor principal", () => {
    const report = buildSectorReport(family, [ticket(2, "Novo")], options);
    expect(report.areas.find((row) => row.key === "Tecnologia")?.open).toBe(1);
  });
});
