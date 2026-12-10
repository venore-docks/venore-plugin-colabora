import { describe, expect, it } from "vitest";
import { FALLBACK_CALENDAR } from "./business-hours";
import { buildSectorReport, countNoun, headlineOf, isDirectorRoleName, openBalanceSeries, rankByAttention, situationOf, variation, pauseReasonCounts, rankReportRows, reportFlow, type ReportTicket } from "./sector-report";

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

describe("situação, ordem e frase principal", () => {
  const T = { critOverdue: 5, critUnassignedDays: 3 };
  const overdueTicket = (group: number) => ticket(group, "Em andamento", { prazo_entrega: "2026-11-29T12:00:00Z" });
  const rowsOf = (tickets: ReportTicket[]) => buildSectorReport(groups, tickets, options).areas;

  it("plural de contagens", () => {
    expect(countNoun(1, "vencido", "vencidos")).toBe("1 vencido");
    expect(countNoun(0, "vencido", "vencidos")).toBe("0 vencidos");
    expect(countNoun(2, "vencido", "vencidos")).toBe("2 vencidos");
  });

  it("situação: nenhum problema, um vencido, vários vencidos", () => {
    expect(situationOf({ overdue: 0, unassigned: 0, oldestUnassignedS: null }, T)).toBe("em_dia");
    expect(situationOf({ overdue: 1, unassigned: 0, oldestUnassignedS: null }, T)).toBe("atencao");
    expect(situationOf({ overdue: 4, unassigned: 0, oldestUnassignedS: null }, T)).toBe("atencao");
    expect(situationOf({ overdue: 5, unassigned: 0, oldestUnassignedS: null }, T)).toBe("critico");
  });

  it("situação: sem responsável vira crítico só depois do limite de dias", () => {
    const day = 24 * 3600;
    expect(situationOf({ overdue: 0, unassigned: 2, oldestUnassignedS: 2 * day }, T)).toBe("atencao");
    expect(situationOf({ overdue: 0, unassigned: 2, oldestUnassignedS: 3 * day }, T)).toBe("atencao");
    expect(situationOf({ overdue: 0, unassigned: 2, oldestUnassignedS: 3 * day + 1 }, T)).toBe("critico");
  });

  it("calcula a idade do mais antigo sem responsável e o em aberto no começo da janela", () => {
    const rows = rowsOf([
      ticket(1, "Novo", { owner_id: 1, created_at: "2026-11-25T15:00:00Z" }), // 5 dias
      ticket(1, "Novo", { owner_id: 1, created_at: "2026-11-28T15:00:00Z" }),
      ticket(1, "Novo", { created_at: "2026-10-01T12:00:00Z" }), // aberto desde antes da janela
      ticket(1, "Finalizado", { created_at: "2026-10-05T12:00:00Z", close_at: "2026-11-10T12:00:00Z", updated_at: "2026-11-10T12:00:00Z" }), // fechou dentro da janela: estava aberto no começo
      ticket(1, "Finalizado", { created_at: "2026-09-05T12:00:00Z", close_at: "2026-10-10T12:00:00Z", updated_at: "2026-10-10T12:00:00Z" }), // fechou antes: não estava
    ]);
    const ti = rows.find((row) => row.key === "TI")!;
    expect(ti.oldestUnassignedS).toBe(5 * 24 * 3600);
    expect(ti.previousOpen).toBe(2);
    expect(ti.open).toBe(3);
    expect(variation(ti.open, ti.previousOpen)).toBe(1);
  });

  it("sem chamado sem responsável, a idade é nula; sem histórico, variação nula", () => {
    const ti = rowsOf([ticket(1, "Novo")]).find((row) => row.key === "TI")!;
    expect(ti.oldestUnassignedS).toBeNull();
    expect(variation(3, null)).toBeNull();
  });

  it("ordena do mais crítico ao menos, e vencidos antes de sem responsável", () => {
    const tickets = [
      ...Array.from({ length: 5 }, () => overdueTicket(3)), // RH: crítico
      overdueTicket(1), // TI: atenção, 1 vencido
      ticket(2, "Novo", { owner_id: 1 }), // TI::Suporte conta no TI
    ];
    const ranked = rankByAttention(rowsOf(tickets), T);
    expect(ranked.map((row) => row.key)).toEqual(["RH", "TI"]);
  });

  describe("frase principal", () => {
    const managers = { RH: ["Ana Lima", "Bruno Dias"], TI: [] as string[] };

    it("nenhum problema", () => {
      const rows = rowsOf([ticket(1, "Em andamento"), ticket(3, "Em andamento")]);
      const total = buildSectorReport(groups, [ticket(1, "Em andamento")], options).total;
      expect(headlineOf(rankByAttention(rows, T), total, managers, T)).toEqual({ kind: "em_dia", open: total.open });
    });

    it("um só vencido", () => {
      const tickets = [overdueTicket(3), ticket(1, "Em andamento")];
      const report = buildSectorReport(groups, tickets, options);
      expect(headlineOf(rankByAttention(report.areas, T), report.total, managers, T)).toEqual({ kind: "unico_vencido", sector: "RH", managers: ["Ana Lima", "Bruno Dias"] });
    });

    it("vários setores com problema: o maior, o gestor, os outros e a idade", () => {
      const tickets = [...Array.from({ length: 5 }, () => overdueTicket(3)), overdueTicket(1), ticket(1, "Novo", { owner_id: 1, created_at: "2026-11-22T15:00:00Z" })];
      const report = buildSectorReport(groups, tickets, options);
      const headline = headlineOf(rankByAttention(report.areas, T), report.total, managers, T);
      expect(headline).toMatchObject({ kind: "maior_problema", sector: "RH", overdue: 5, unassigned: 0, managers: ["Ana Lima", "Bruno Dias"], others: ["TI"], moreOthers: 0 });
    });

    it("setor sem gestor: a lista de gestores vem vazia (a tela diz 'sem gestor definido')", () => {
      const tickets = [...Array.from({ length: 5 }, () => overdueTicket(1))];
      const report = buildSectorReport(groups, tickets, options);
      const headline = headlineOf(rankByAttention(report.areas, T), report.total, managers, T);
      expect(headline).toMatchObject({ kind: "maior_problema", sector: "TI", managers: [] });
    });

    it("considera sem responsável, não só vencidos", () => {
      const tickets = [ticket(3, "Novo", { owner_id: 1, created_at: "2026-11-20T15:00:00Z" })];
      const report = buildSectorReport(groups, tickets, options);
      const headline = headlineOf(rankByAttention(report.areas, T), report.total, managers, T);
      expect(headline).toMatchObject({ kind: "maior_problema", sector: "RH", overdue: 0, unassigned: 1, oldestUnassignedDays: 10 });
    });
  });

  it("saldo em aberto: termina no número de hoje e reflete entradas e saídas", () => {
    const tickets = [
      ticket(1, "Novo", { created_at: "2026-10-01T12:00:00Z" }),
      ticket(1, "Finalizado", { created_at: "2026-10-01T12:00:00Z", close_at: "2026-11-20T12:00:00Z", updated_at: "2026-11-20T12:00:00Z" }),
    ];
    const series = openBalanceSeries(tickets, { now: NOW, days: 30, timezone: "America/Sao_Paulo" });
    expect(series.at(-1)?.open).toBe(1);
    expect(series[0]?.open).toBe(2);
    expect(series).toHaveLength(16);
  });

  it("período sem nenhum chamado: série zerada e sem erro", () => {
    expect(openBalanceSeries([], { now: NOW, days: 7, timezone: "America/Sao_Paulo" }).every((point) => point.open === 0)).toBe(true);
  });
});
