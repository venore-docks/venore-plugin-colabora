import { describe, expect, it } from "vitest";
import { FALLBACK_CALENDAR } from "./business-hours";
import { buildSectorReport, countNoun, isDirectorRoleName, openBalanceSeries, openPauseByTicket, openStateByTicket, openTicketLines, pausedTicketLines, resolveListWindow, stateBreakdown, sortSectorRows, variation, pauseReasonCounts, rankReportRows, reportFlow, type ReportTicket } from "./sector-report";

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

describe("idade, variação, ordenação e saldo", () => {
  const overdueTicket = (group: number) => ticket(group, "Em andamento", { prazo_entrega: "2026-11-29T12:00:00Z" });
  const rowsOf = (tickets: ReportTicket[]) => buildSectorReport(groups, tickets, options).areas;

  it("plural de contagens", () => {
    expect(countNoun(1, "vencido", "vencidos")).toBe("1 vencido");
    expect(countNoun(0, "vencido", "vencidos")).toBe("0 vencidos");
    expect(countNoun(2, "vencido", "vencidos")).toBe("2 vencidos");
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

  it("ordena a tabela pela coluna: números do maior para o menor, nome em ordem alfabética, tempo nulo no fim", () => {
    const rows = rowsOf([
      ...Array.from({ length: 3 }, () => overdueTicket(3)),
      overdueTicket(1),
      ticket(1, "Novo", { owner_id: 1 }),
      ticket(1, "Novo", { owner_id: 1 }),
      ticket(1, "Finalizado", { created_at: "2026-11-20T12:00:00Z", close_at: "2026-11-25T12:00:00Z", updated_at: "2026-11-25T12:00:00Z" }),
    ]);
    expect(sortSectorRows(rows, "overdue").map((row) => row.key)).toEqual(["RH", "TI"]);
    expect(sortSectorRows(rows, "unassigned").map((row) => row.key)).toEqual(["TI", "RH"]);
    expect(sortSectorRows(rows, "label").map((row) => row.key)).toEqual(["RH", "TI"]);
    expect(sortSectorRows(rows, "leadTimeS").map((row) => row.key)).toEqual(["TI", "RH"]);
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

describe("chamados do setor e pausas", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const base = { updated_at: "2026-12-09T12:00:00Z" };
  const names = new Map([[7, "Ana"]]);
  const mk = (id: number, extra: Record<string, unknown>) => ({ id, group_id: 1, number: `10${id}`, title: `Chamado ${id}`, group: "TI", state: "Em andamento", owner_id: 7, created_at: "2026-12-08T12:00:00Z", ...base, ...extra }) as unknown as ReportTicket;

  it("lista só os abertos: vencido primeiro, depois sem responsável, depois o mais antigo", () => {
    const tickets = [
      mk(1, { created_at: "2026-12-09T12:00:00Z" }),
      mk(2, { state: "Finalizado" }),
      mk(3, { owner_id: 1, state: "Novo" }),
      mk(4, { prazo_entrega: "2026-12-01T12:00:00Z", created_at: "2026-12-09T00:00:00Z" }),
      mk(5, { created_at: "2026-12-01T12:00:00Z" }),
    ];
    const { lines, total } = openTicketLines(tickets, { now, calendar: FALLBACK_CALENDAR, ownerNames: names });
    expect(total).toBe(4);
    expect(lines.map((line) => line.id)).toEqual([4, 3, 5, 1]);
    expect(lines[0]).toMatchObject({ overdue: true, ownerName: "Ana", number: "104" });
    expect(lines[1].ownerName).toBeNull();
  });

  it("mostra há quanto tempo o chamado está no estado atual, só se o registro for do mesmo estado", () => {
    const since = openStateByTicket([
      { ticketId: 1, stateName: "Em andamento", startedAt: new Date("2026-12-09T12:00:00Z"), endedAt: null },
      { ticketId: 2, stateName: "Novo", startedAt: new Date("2026-12-01T12:00:00Z"), endedAt: null },
      { ticketId: 3, stateName: "Em andamento", startedAt: new Date("2026-12-01T12:00:00Z"), endedAt: new Date("2026-12-02T12:00:00Z") },
    ]);
    const { lines } = openTicketLines([mk(1, {}), mk(2, {}), mk(3, {}), mk(4, {})], { now, calendar: FALLBACK_CALENDAR, ownerNames: names, stateSince: since });
    const byId = new Map(lines.map((line) => [line.id, line.stateAgeS]));
    expect([byId.get(1), byId.get(2), byId.get(3), byId.get(4)]).toEqual([86_400, null, null, null]);
  });

  it("corta a lista no limite e diz o total", () => {
    const tickets = [1, 2, 3].map((id) => mk(id, {}));
    const { lines, total } = openTicketLines(tickets, { now, calendar: FALLBACK_CALENDAR, ownerNames: names, limit: 2 });
    expect([lines.length, total]).toEqual([2, 3]);
  });

  it("pausas: motivo e início vêm do intervalo aberto; sem registro, motivo vazio; mais antigo primeiro", () => {
    const pauses = openPauseByTicket([
      { ticketId: 1, stateName: "Em pausa", startedAt: new Date("2026-12-09T12:00:00Z"), endedAt: null, motivoPausa: "aguardando_peca" },
      { ticketId: 2, stateName: "Em pausa", startedAt: new Date("2026-12-01T12:00:00Z"), endedAt: new Date("2026-12-02T12:00:00Z"), motivoPausa: "x" },
      { ticketId: 4, stateName: "Em andamento", startedAt: new Date("2026-12-01T12:00:00Z"), endedAt: null, motivoPausa: null },
    ]);
    expect([...pauses.keys()]).toEqual([1]);
    const lines = pausedTicketLines([mk(1, { state: "Em pausa" }), mk(2, { state: "Em pausa" }), mk(3, { state: "Em andamento" }), mk(5, { state: "Em pausa", motivo_pausa: "outro" })], pauses, { now, ownerNames: names });
    expect(lines.map((line) => [line.id, line.reason, line.sinceS])).toEqual([[1, "aguardando_peca", 86_400], [2, "", null], [5, "outro", null]]);
  });

  it("pausas: o motivo do próprio chamado vale mais que o registro do banco", () => {
    const pauses = openPauseByTicket([{ ticketId: 1, stateName: "Em pausa", startedAt: new Date("2026-12-09T12:00:00Z"), endedAt: null, motivoPausa: null }]);
    const lines = pausedTicketLines([mk(1, { state: "Em pausa", motivo_pausa: "urgencia" })], pauses, { now, ownerNames: names });
    expect([lines[0].reason, lines[0].sinceS]).toEqual(["urgencia", 86_400]);
  });
});

describe("chamados abertos no período, por situação atual", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const mk = (id: number, state: string, created: string, owner: number | null = 7) => ({ id, group_id: 1, state, owner_id: owner, created_at: created, updated_at: created }) as unknown as ReportTicket;

  it("conta só os criados na janela e separa pela situação de hoje; a soma fecha o total", () => {
    const tickets = [
      mk(1, "Novo", "2026-12-09T12:00:00Z", 1),
      mk(2, "Em análise", "2026-12-08T12:00:00Z", 1),
      mk(3, "Em andamento", "2026-12-05T12:00:00Z"),
      mk(4, "Em pausa", "2026-12-05T12:00:00Z"),
      mk(5, "Aguardando solicitante", "2026-12-04T12:00:00Z"),
      mk(6, "Concluído", "2026-12-04T12:00:00Z"),
      mk(7, "Finalizado", "2026-12-04T12:00:00Z"),
      mk(8, "Finalizado", "2026-10-01T12:00:00Z"),
    ];
    const result = stateBreakdown(tickets, resolveListWindow({}, now));
    expect(result).toEqual({ total: 7, withManager: 2, inService: 2, awaitingRequester: 1, concluded: 1, finalized: 1, other: 0 });
    expect(stateBreakdown(tickets, resolveListWindow({ lista: "7" }, now)).total).toBe(7);
    expect(stateBreakdown(tickets, resolveListWindow({ de: "2026-12-04", ate: "2026-12-05" }, now)).total).toBe(5);
  });

  it("período informado: dia inteiro no fuso de Brasília; inválido volta aos 30 dias", () => {
    const window = resolveListWindow({ de: "2026-12-04", ate: "2026-12-05" }, now);
    expect([window.kind, window.invalid, window.from.toISOString(), window.to.toISOString()]).toEqual(["custom", false, "2026-12-04T03:00:00.000Z", "2026-12-06T02:59:59.999Z"]);
    for (const bad of [{ de: "2026-12-06", ate: "2026-12-05" }, { de: "2026-02-31", ate: "2026-03-01" }, { de: "2025-01-01", ate: "2026-12-01" }, { de: "2026-12-01" }, { de: "x", ate: "y" }]) {
      const result = resolveListWindow(bad, now);
      expect([result.kind, result.invalid]).toEqual(["30", true]);
    }
  });
});
