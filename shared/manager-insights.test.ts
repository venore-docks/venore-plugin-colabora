import { describe, expect, it } from "vitest";
import { FALLBACK_CALENDAR } from "./business-hours";
import {
  attentionItems,
  deadlineBucketOf,
  deadlineSummary,
  flowSeries,
  leadTimeSeconds,
  median,
  parseBasis,
  parseDeadlineFilter,
  parsePeriod,
  stageBars,
  stageLoads,
  type AttentionTicket,
} from "./manager-insights";
import type { StepStat } from "./sector-timers";

// Segunda-feira, 30/11/2026, 12h em Brasília (calendário de reserva: seg–sex 9h–17h).
const NOW = new Date("2026-11-30T15:00:00Z");
const cal = FALLBACK_CALENDAR;
const TZ = "America/Sao_Paulo";

describe("prazo de entrega", () => {
  const base = { step: "em_andamento" as const, ownerId: 5 };

  it("só vale com responsável e nas etapas de trabalho", () => {
    expect(deadlineBucketOf({ ...base, ownerId: null, deadline: null }, NOW, cal)).toBeNull();
    expect(deadlineBucketOf({ ...base, step: "novo", deadline: null }, NOW, cal)).toBeNull();
    // entregue: vencer depois não é atraso
    expect(deadlineBucketOf({ ...base, step: "concluido", deadline: "2026-11-01T12:00:00Z" }, NOW, cal)).toBeNull();
    // fora do fluxo, com responsável, conta
    expect(deadlineBucketOf({ ...base, step: null, deadline: null }, NOW, cal)).toBe("sem_prazo");
  });

  it("vencido, em breve (até 2 dias úteis), no prazo e sem prazo", () => {
    expect(deadlineBucketOf({ ...base, deadline: "2026-11-30T14:00:00Z" }, NOW, cal)).toBe("vencido");
    // quarta 12h = 16 h úteis depois de segunda 12h: exatamente 2 dias úteis
    expect(deadlineBucketOf({ ...base, deadline: "2026-12-02T15:00:00Z" }, NOW, cal)).toBe("em_breve");
    expect(deadlineBucketOf({ ...base, deadline: "2026-12-03T15:00:00Z" }, NOW, cal)).toBe("no_prazo");
    expect(deadlineBucketOf({ ...base, deadline: null }, NOW, cal)).toBe("sem_prazo");
    expect(deadlineBucketOf({ ...base, deadline: "lixo" }, NOW, cal)).toBe("sem_prazo");
  });

  it("fim de semana não conta para o 'em breve'", () => {
    const friday = new Date("2026-11-27T19:00:00Z"); // sexta 16h
    // segunda 16h: 1 h de sexta + 7 h de segunda = 1 dia útil
    expect(deadlineBucketOf({ ...base, deadline: "2026-11-30T19:00:00Z" }, friday, cal)).toBe("em_breve");
  });

  it("resume os abertos e ignora os que não têm prazo aplicável", () => {
    const summary = deadlineSummary(
      [
        { ...base, deadline: "2026-11-29T12:00:00Z" },
        { ...base, deadline: null },
        { ...base, ownerId: null, deadline: null },
        { ...base, deadline: "2026-12-20T12:00:00Z" },
      ],
      NOW,
      cal,
    );
    expect(summary).toEqual({ vencido: 1, em_breve: 0, no_prazo: 1, sem_prazo: 1, tracked: 3 });
  });

  it("lê o filtro da URL", () => {
    expect(parseDeadlineFilter("vencido")).toBe("vencido");
    expect(parseDeadlineFilter("qualquer")).toBeUndefined();
    expect(parseDeadlineFilter(undefined)).toBeUndefined();
  });
});

describe("entraram × finalizados", () => {
  it("7 dias: um ponto por dia local, incluindo dias sem nada", () => {
    const series = flowSeries([new Date("2026-11-30T13:00:00Z"), new Date("2026-11-24T12:00:00Z")], [new Date("2026-11-30T02:00:00Z")], { now: NOW, days: 7, timezone: TZ });
    expect(series.granularity).toBe("dia");
    expect(series.buckets.map((bucket) => bucket.label)).toEqual(["24/11", "25/11", "26/11", "27/11", "28/11", "29/11", "30/11"]);
    expect(series.buckets[0].entered).toBe(1);
    expect(series.buckets[6].entered).toBe(1);
    // 30/11 02h UTC = 29/11 23h em Brasília
    expect(series.buckets[5].finished).toBe(1);
    expect(series).toMatchObject({ entered: 2, finished: 1 });
  });

  it("30 dias: semanas começando na segunda; fora da janela não conta", () => {
    const series = flowSeries([new Date("2026-11-04T12:00:00Z"), new Date("2026-10-01T12:00:00Z")], [], { now: NOW, days: 30, timezone: TZ });
    expect(series.granularity).toBe("semana");
    // primeiro dia da janela: 01/11 (domingo) → semana de 26/10
    expect(series.buckets[0].key).toBe("2026-10-26");
    expect(series.buckets.at(-1)?.key).toBe("2026-11-30");
    expect(series.buckets.find((bucket) => bucket.key === "2026-11-02")?.entered).toBe(1);
    expect(series.entered).toBe(1);
  });
});

describe("tempo até finalizar", () => {
  it("mediana", () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(3);
  });

  it("útil pelo calendário ou corrido", () => {
    const items = [{ createdAt: new Date("2026-11-27T19:00:00Z"), finishedAt: new Date("2026-11-30T13:00:00Z") }]; // sexta 16h → segunda 10h
    expect(leadTimeSeconds(items, "uteis", cal)).toBe(2 * 3600);
    expect(leadTimeSeconds(items, "corrido", cal)).toBe(66 * 3600);
    expect(leadTimeSeconds([], "uteis", cal)).toBeNull();
  });
});

describe("onde os chamados param", () => {
  const stat = (step: StepStat["step"], averageS: number): StepStat => ({ step, label: step, tickets: 1, averageS, maxS: averageS, totalS: averageS });

  it("marca o gargalo só entre as etapas da equipe", () => {
    const bars = stageBars([stat("novo", 100), stat("autorizado", 500), stat("concluido", 900)]);
    expect(bars.find((bar) => bar.step === "autorizado")?.bottleneck).toBe(true);
    expect(bars.find((bar) => bar.step === "concluido")).toMatchObject({ turn: "solicitante", bottleneck: false });
  });

  it("sem com o que comparar, não há gargalo", () => {
    expect(stageBars([stat("novo", 100), stat("concluido", 900)]).some((bar) => bar.bottleneck)).toBe(false);
  });
});

describe("carga por agente", () => {
  it("conta por estado, ordena e separa quem está livre", () => {
    const loads = stageLoads(
      [
        { id: 1, name: "Bia" },
        { id: 2, name: "Ana" },
        { id: 3, name: "Caio" },
      ],
      [[{ state: "Em andamento" }], [{ state: "Atribuído" }, { state: "Em pausa" }, { state: "Concluído" }], []],
    );
    expect(loads.busy.map((row) => row.name)).toEqual(["Ana", "Bia"]);
    expect(loads.busy[0].segments).toEqual({ em_andamento: 0, atribuido: 1, em_pausa: 1, aguardando_solicitante: 0, outros: 1 });
    expect(loads.idle).toEqual([{ id: 3, name: "Caio" }]);
    expect(loads.average).toBe(1.3);
  });

  it("equipe vazia", () => {
    expect(stageLoads([], [])).toEqual({ busy: [], idle: [], average: 0 });
  });
});

describe("precisa de você", () => {
  let nextId = 0;
  const ticket = (overrides: Partial<AttentionTicket>): AttentionTicket => ({
    id: (nextId += 1),
    state: "Em andamento",
    step: "em_andamento",
    ownerId: 5,
    deadline: null,
    priority: "2 normal",
    createdAt: "2026-11-20T12:00:00Z",
    updatedAt: "2026-11-29T12:00:00Z",
    customerWaiting: false,
    ...overrides,
  });

  it("um motivo por chamado, do mais grave ao menos", () => {
    const late = ticket({ deadline: "2026-11-28T12:00:00Z", customerWaiting: true });
    const noOwner = ticket({ state: "Autorizado", step: "autorizado", ownerId: null });
    const decision = ticket({ state: "Novo", step: "novo", ownerId: null });
    const replied = ticket({ customerWaiting: true });
    const quiet = ticket({});
    const items = attentionItems([replied, quiet, decision, noOwner, late], { now: NOW, calendar: cal });
    expect(items.map((item) => [item.id, item.reason])).toEqual([
      [late.id, "prazo_vencido"],
      [noOwner.id, "sem_responsavel"],
      [decision.id, "decisao"],
      [replied.id, "solicitante_respondeu"],
    ]);
  });

  it("pausa só pede atenção depois de 1 dia útil, contado desde a pausa registrada", () => {
    const paused = ticket({ state: "Em pausa", step: "em_pausa" });
    const recent = new Map([[paused.id, new Date("2026-11-30T13:00:00Z")]]);
    expect(attentionItems([paused], { now: NOW, calendar: cal, stepSince: recent })).toEqual([]);
    const old = new Map([[paused.id, new Date("2026-11-26T13:00:00Z")]]);
    expect(attentionItems([paused], { now: NOW, calendar: cal, stepSince: old })[0].reason).toBe("pausa_longa");
  });

  it("dentro do mesmo motivo: urgente primeiro, depois o mais antigo", () => {
    const old = ticket({ state: "Novo", step: "novo", ownerId: null, createdAt: "2026-10-01T12:00:00Z" });
    const urgent = ticket({ state: "Novo", step: "novo", ownerId: null, priority: "3 high" });
    const items = attentionItems([old, urgent], { now: NOW, calendar: cal });
    expect(items.map((item) => item.id)).toEqual([urgent.id, old.id]);
  });
});

describe("parâmetros", () => {
  it("período e tipo de tempo", () => {
    expect(parsePeriod("7")).toBe(7);
    expect(parsePeriod("15")).toBe(30);
    expect(parsePeriod(undefined)).toBe(30);
    expect(parseBasis("corrido")).toBe("corrido");
    expect(parseBasis("x")).toBe("uteis");
  });
});
