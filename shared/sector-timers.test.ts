import { describe, expect, it } from "vitest";
import { FALLBACK_CALENDAR } from "./business-hours";
import { aggregateSectorTimers, intervalSeconds, type IntervalRow } from "./sector-timers";

const NOW = new Date("2026-11-30T15:00:00Z");
const at = (secondsBeforeNow: number) => new Date(NOW.getTime() - secondsBeforeNow * 1000);
const row = (partial: Partial<IntervalRow> & Pick<IntervalRow, "ticketId" | "stateName">): IntervalRow => ({
  groupId: 21,
  agentId: null,
  startedAt: at(86400),
  endedAt: null,
  corridoS: null,
  uteisS: null,
  ...partial,
});
const closed = (ticketId: number, stateName: string, seconds: number, extra: Partial<IntervalRow> = {}) =>
  row({ ticketId, stateName, startedAt: at(500000), endedAt: at(500000 - seconds), corridoS: seconds, uteisS: seconds, ...extra });

const rows: IntervalRow[] = [
  closed(1, "Novo", 3600),
  closed(1, "Em andamento", 7200, { agentId: 7 }),
  closed(1, "Em pausa", 3600, { agentId: 7 }),
  row({ ticketId: 1, stateName: "Em andamento", agentId: 7, startedAt: at(1800) }),
  closed(2, "Novo", 10800),
  row({ ticketId: 2, stateName: "Em andamento", agentId: 8, startedAt: at(3600) }),
  // Fora da janela (terminou antes), finalizado e estado desconhecido: não entram.
  closed(3, "Novo", 999, { endedAt: new Date("2026-01-01T00:00:00Z") }),
  row({ ticketId: 4, stateName: "Finalizado", startedAt: at(100) }),
  row({ ticketId: 5, stateName: "Estado inventado", startedAt: at(100) }),
];
const options = { now: NOW, calendar: FALLBACK_CALENDAR, basis: "corrido" as const, since: new Date("2026-11-01T00:00:00Z") };

describe("aggregateSectorTimers", () => {
  const result = aggregateSectorTimers(rows, options);

  it("conta só os chamados da janela e com etapa do fluxo", () => {
    expect(result.tickets).toBe(2);
  });

  it("por etapa: chamados, média por chamado, maior e total (somando as voltas à mesma etapa)", () => {
    const novo = result.steps.find((step) => step.step === "novo");
    expect(novo).toMatchObject({ tickets: 2, averageS: 7200, maxS: 10800, totalS: 14400 });
    const work = result.steps.find((step) => step.step === "em_andamento");
    // chamado 1: 7200 + 1800 (aberto); chamado 2: 3600 (aberto)
    expect(work).toMatchObject({ tickets: 2, averageS: 6300, maxS: 9000, totalS: 12600 });
    expect(result.steps.map((step) => step.step)).toEqual(["novo", "em_andamento", "em_pausa"]);
  });

  it("por agente: tempo em Em andamento, do maior para o menor", () => {
    expect(result.agents).toEqual([
      { agentId: 7, tickets: 1, workS: 9000 },
      { agentId: 8, tickets: 1, workS: 3600 },
    ]);
  });

  it("mais demorados: só as etapas em curso, a mais antiga primeiro", () => {
    expect(result.slowest.map((item) => [item.ticketId, item.seconds])).toEqual([
      [2, 3600],
      [1, 1800],
    ]);
  });

  it("responsável 1 (a fila) não vira agente", () => {
    const queued = aggregateSectorTimers([closed(9, "Em andamento", 100, { agentId: 1 })], options);
    expect(queued.agents).toEqual([]);
  });
});

describe("intervalSeconds", () => {
  it("fechado usa o valor gravado da base escolhida; aberto calcula até agora", () => {
    const fechado = closed(1, "Novo", 3600, { corridoS: 3600, uteisS: 1200 });
    expect(intervalSeconds(fechado, "corrido", NOW, FALLBACK_CALENDAR)).toBe(3600);
    expect(intervalSeconds(fechado, "uteis", NOW, FALLBACK_CALENDAR)).toBe(1200);
    expect(intervalSeconds(row({ ticketId: 1, stateName: "Novo", startedAt: at(90) }), "corrido", NOW, FALLBACK_CALENDAR)).toBe(90);
  });

  it("tempo útil do intervalo aberto respeita o expediente (segunda 12:00–13:00 -03:00 = 1 h útil)", () => {
    const start = new Date("2026-11-30T15:00:00Z"); // segunda 12:00
    const useful = intervalSeconds(row({ ticketId: 1, stateName: "Novo", startedAt: start }), "uteis", new Date("2026-11-30T16:00:00Z"), FALLBACK_CALENDAR);
    expect(useful).toBe(3600);
  });
});
