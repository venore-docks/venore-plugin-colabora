import { describe, expect, it } from "vitest";
import type { TicketHistoryEntry, TimeBudget } from "../contracts/types";
import { FALLBACK_CALENDAR } from "./business-hours";
import { buildTimeBudget, countSignals, effortFromHistory, effortFromIntervals, formatBusinessDuration, liveBudget } from "./time-budget";

// Calendário de reserva: seg–sex 9h–17h em São Paulo (12:00–20:00 UTC), 1 dia útil = 8 h. 24/11/2026 é terça.
const calendar = FALLBACK_CALENDAR;
const H = 3600;
const state = (at: string, from: string, to: string): TicketHistoryEntry => ({ at, kind: "state", from, to, byName: null });

describe("effortFromHistory", () => {
  it("soma só Em andamento, em horas úteis, e acha o início da etapa atual", () => {
    const history = [
      state("2026-11-24T12:00:00Z", "Novo", "Atribuído"),
      state("2026-11-24T13:00:00Z", "Atribuído", "Em andamento"),
      state("2026-11-24T15:00:00Z", "Em andamento", "Em pausa"),
      state("2026-11-24T16:00:00Z", "Em pausa", "Em andamento"),
    ];
    const effort = effortFromHistory({ history, createdAt: "2026-11-24T11:00:00Z", currentStep: "em_andamento", now: new Date("2026-11-24T18:00:00Z"), calendar });
    // 13–15 (2 h) + 16–18 (2 h, correndo); a pausa não conta.
    expect(effort.usedS).toBe(4 * H);
    expect(effort.stepSince).toBe("2026-11-24T16:00:00.000Z");
  });

  it("fora do expediente não consome", () => {
    const history = [state("2026-11-24T19:00:00Z", "Atribuído", "Em andamento")];
    // 19:00–20:00 UTC úteis (1 h); a noite não conta; quarta 12:00–13:00 (1 h).
    const effort = effortFromHistory({ history, createdAt: "2026-11-24T18:00:00Z", currentStep: "em_andamento", now: new Date("2026-11-25T13:00:00Z"), calendar });
    expect(effort.usedS).toBe(2 * H);
  });
});

describe("effortFromIntervals", () => {
  it("usa o tempo útil guardado nos fechados e calcula o aberto", () => {
    const effort = effortFromIntervals(
      [
        { stateName: "Em andamento", startedAt: new Date("2026-11-24T12:00:00Z"), endedAt: new Date("2026-11-24T14:00:00Z"), uteisS: 2 * H },
        { stateName: "Em pausa", startedAt: new Date("2026-11-24T14:00:00Z"), endedAt: new Date("2026-11-24T15:00:00Z"), uteisS: H },
        { stateName: "Em andamento", startedAt: new Date("2026-11-24T15:00:00Z"), endedAt: null, uteisS: null },
      ],
      new Date("2026-11-24T16:30:00Z"),
      calendar,
    );
    expect(effort).toEqual({ usedS: 3.5 * H, stepSince: "2026-11-24T15:00:00.000Z" });
  });

  it("sem registro é desconhecido", () => {
    expect(effortFromIntervals([], new Date(), calendar)).toBeNull();
  });
});

describe("buildTimeBudget e liveBudget", () => {
  const now = new Date("2026-11-24T14:00:00Z");
  const budget = (over: Partial<Parameters<typeof buildTimeBudget>[0]> = {}): TimeBudget =>
    buildTimeBudget({ step: "em_andamento", estimateKey: "1d", estimateLabel: "1 dia", deadline: "2026-11-26T20:00:00Z", effort: { usedS: 2 * H, stepSince: "2026-11-24T12:00:00Z" }, now, calendar, ...over })!;

  it("fora das etapas de atendimento não há medição", () => {
    expect(budget({ step: "novo" })).toBeNull();
    expect(budget({ step: "concluido" })).toBeNull();
  });

  it("converte o previsto em segundos úteis e mede o prazo em horas úteis", () => {
    const value = budget();
    expect(value.estimateS).toBe(8 * H);
    // ter 14:00–20:00 (6 h) + qua (8 h) + qui (8 h)
    expect(value.deadlineLeftS).toBe(22 * H);
  });

  it("conta ao vivo só Em andamento, dentro do expediente", () => {
    const status = liveBudget(budget(), calendar, new Date("2026-11-24T16:00:00Z"));
    expect(status.effort).toMatchObject({ usedS: 4 * H, ratio: 0.5, tone: "ok", running: true });
    expect(status.deadline).toMatchObject({ tone: "ok", leftS: 20 * H });
    expect(status.stepElapsedMs).toBe(4 * H * 1000);
    const paused = liveBudget(budget({ step: "em_pausa" }), calendar, new Date("2026-11-24T16:00:00Z"));
    expect(paused.effort?.usedS).toBe(2 * H);
  });

  it("amarelo a partir de 80%, vermelho acima do previsto", () => {
    expect(liveBudget(budget({ effort: { usedS: 6.5 * H, stepSince: null } }), calendar, now).effort?.tone).toBe("warning");
    const over = liveBudget(budget({ effort: { usedS: 9 * H, stepSince: null } }), calendar, now);
    expect(over.effort).toMatchObject({ tone: "over", overS: H });
    expect(over.level).toBe("over");
  });

  it("prazo em breve (até 2 dias úteis) e vencido, com há quanto tempo", () => {
    expect(liveBudget(budget({ deadline: "2026-11-25T20:00:00Z" }), calendar, now).deadline?.tone).toBe("soon");
    const late = liveBudget(budget({ deadline: "2026-11-24T13:00:00Z" }), calendar, now);
    expect(late.deadline).toMatchObject({ tone: "overdue", overdueMs: H * 1000 });
    expect(late.level).toBe("overdue");
    // Vence enquanto a tela está aberta.
    expect(liveBudget(budget({ deadline: "2026-11-24T15:00:00Z" }), calendar, new Date("2026-11-24T15:30:00Z")).deadline?.tone).toBe("overdue");
  });

  it("em risco: o trabalho que falta não cabe até o prazo", () => {
    // Previsto 2 dias (16 h), consumido 2 h: faltam 14 h; até o prazo (qua 20:00 UTC) há 6 + 8 = 14 h — cabe.
    expect(liveBudget(budget({ estimateKey: "2d", deadline: "2026-11-25T20:00:00Z" }), calendar, now).risk).toBe(false);
    // Prazo na quarta 16:00 UTC: 6 + 4 = 10 h < 14 h.
    const risky = liveBudget(budget({ estimateKey: "2d", deadline: "2026-11-25T16:00:00Z" }), calendar, now);
    expect(risky.risk).toBe(true);
    expect(countSignals([risky, liveBudget(budget({ deadline: "2026-11-24T13:00:00Z" }), calendar, now)])).toEqual({ overdue: 1, over: 0, risk: 1 });
  });

  it("sem registro: prazo segue valendo, consumo desconhecido", () => {
    const status = liveBudget(budget({ effort: null }), calendar, now);
    expect(status.effort).toBeNull();
    expect(status.usedS).toBeNull();
    expect(status.deadline?.tone).toBe("ok");
  });
});

describe("formatBusinessDuration", () => {
  it("usa a jornada útil como dia", () => {
    expect(formatBusinessDuration(22 * H, 8 * H)).toBe("2d 06h");
    expect(formatBusinessDuration(16 * H, 8 * H)).toBe("2d");
    expect(formatBusinessDuration(3 * H + 720, 8 * H)).toBe("03h 12m");
    expect(formatBusinessDuration(540, 8 * H)).toBe("9m");
  });
});

describe("effortFromIntervals com registro atrasado", () => {
  it("o aberto que não bate com a etapa do Zammad não conta nem dá o início da etapa", () => {
    const rows = [
      { stateName: "Em andamento", startedAt: new Date("2026-11-24T12:00:00Z"), endedAt: new Date("2026-11-24T14:00:00Z"), uteisS: 2 * H },
      { stateName: "Em andamento", startedAt: new Date("2026-11-24T15:00:00Z"), endedAt: null, uteisS: null },
    ];
    expect(effortFromIntervals(rows, new Date("2026-11-24T18:00:00Z"), calendar, "em_pausa")).toEqual({ usedS: 2 * H, stepSince: null });
    expect(effortFromIntervals(rows, new Date("2026-11-24T18:00:00Z"), calendar, "em_andamento")).toEqual({ usedS: 5 * H, stepSince: "2026-11-24T15:00:00.000Z" });
  });
});
