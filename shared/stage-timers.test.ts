import { describe, expect, it } from "vitest";
import type { TicketHistoryEntry } from "../contracts/types";
import { WORKER_STEPS, buildStageTimers, formatDuration } from "./stage-timers";

const state = (at: string, from: string, to: string): TicketHistoryEntry => ({ at, kind: "state", from, to, byName: null });
const owner = (at: string): TicketHistoryEntry => ({ at, kind: "owner", from: null, to: "Friedbert", byName: null });

// Aberto 24/11 10:00 -> Em análise 10:30 -> Autorizado 11:00 -> Atribuído 11:10 -> Em andamento 12:00 -> Em pausa 14:00 ->
// Em andamento 15:00 (agora: 17:00, mesmo dia).
const history = [
  state("2026-11-24T10:30:00Z", "Novo", "Em análise"),
  owner("2026-11-24T11:05:00Z"),
  state("2026-11-24T11:00:00Z", "Em análise", "Autorizado"),
  state("2026-11-24T11:10:00Z", "Autorizado", "Atribuído"),
  state("2026-11-24T12:00:00Z", "Atribuído", "Em andamento"),
  state("2026-11-24T14:00:00Z", "Em andamento", "Em pausa"),
  state("2026-11-24T15:00:00Z", "Em pausa", "Em andamento"),
];
const base = { history, createdAt: "2026-11-24T10:00:00Z", currentStep: "em_andamento" as const, closed: false, now: new Date("2026-11-24T17:00:00Z") };
const minutes = (rows: { step: string; seconds: number }[], step: string) => (rows.find((row) => row.step === step)?.seconds ?? 0) / 60;

describe("buildStageTimers", () => {
  it("gestor: todas as etapas, somando as voltas à mesma etapa, e o total do chamado", () => {
    const timers = buildStageTimers({ ...base, scope: "all" })!;
    expect(timers.rows.map((row) => row.step)).toEqual(["novo", "em_analise", "autorizado", "atribuido", "em_andamento", "em_pausa"]);
    expect(minutes(timers.rows, "novo")).toBe(30);
    expect(minutes(timers.rows, "em_analise")).toBe(30);
    expect(minutes(timers.rows, "autorizado")).toBe(10);
    expect(minutes(timers.rows, "atribuido")).toBe(50);
    // 12:00-14:00 (2 h) + 15:00-17:00 (2 h, correndo)
    expect(minutes(timers.rows, "em_andamento")).toBe(240);
    expect(minutes(timers.rows, "em_pausa")).toBe(60);
    expect(timers.total).toBe(7 * 3600);
  });

  it("só a etapa atual corre", () => {
    const timers = buildStageTimers({ ...base, scope: "all" })!;
    expect(timers.rows.filter((row) => row.running).map((row) => row.step)).toEqual(["em_andamento"]);
  });

  it("responsável: só as etapas do trabalho dele e sem total", () => {
    const timers = buildStageTimers({ ...base, scope: "own" })!;
    expect(timers.total).toBeNull();
    expect(timers.rows.map((row) => row.step)).toEqual(["atribuido", "em_andamento", "em_pausa"]);
    expect(timers.rows.every((row) => WORKER_STEPS.includes(row.step))).toBe(true);
  });

  it("chamado sem mudança de estado: a etapa atual conta desde a abertura", () => {
    const timers = buildStageTimers({ ...base, history: [owner("2026-11-24T10:20:00Z")], currentStep: "novo", scope: "all" })!;
    expect(timers.rows).toEqual([{ step: "novo", label: "Novo", seconds: 7 * 3600, running: true }]);
  });

  it("Finalizado: nenhum cronômetro corre e o tempo para na data da finalização", () => {
    const timers = buildStageTimers({
      ...base,
      history: [state("2026-11-24T11:00:00Z", "Novo", "Em andamento"), state("2026-11-24T13:00:00Z", "Em andamento", "Concluído"), state("2026-11-24T14:00:00Z", "Concluído", "Finalizado")],
      currentStep: "finalizado",
      closed: true,
      scope: "all",
    })!;
    expect(timers.rows.some((row) => row.running)).toBe(false);
    expect(timers.rows.map((row) => row.step)).toEqual(["novo", "em_andamento", "concluido"]);
    expect(timers.total).toBe(4 * 3600);
  });

  it("fora do fluxo da FEM ou sem nada a mostrar: null", () => {
    expect(buildStageTimers({ ...base, currentStep: null, scope: "all" })).toBeNull();
    expect(buildStageTimers({ ...base, history: [], currentStep: "concluido", closed: true, scope: "own" })).toBeNull();
  });

  it("estado desconhecido no histórico não derruba o cálculo", () => {
    const timers = buildStageTimers({ ...base, history: [state("2026-11-24T11:00:00Z", "Novo", "Estado inventado")], currentStep: "novo", scope: "all" })!;
    expect(timers.rows.map((row) => row.step)).toEqual(["novo"]);
  });
});

describe("formatDuration", () => {
  it("dias, horas e minutos; segundos só quando o relógio corre", () => {
    expect(formatDuration(0)).toBe("00m");
    expect(formatDuration(95 * 60)).toBe("01h 35m");
    expect(formatDuration(26 * 3600 + 5 * 60)).toBe("1d 02h 05m");
    expect(formatDuration(75, true)).toBe("01m 15s");
    expect(formatDuration(3600 + 61, true)).toBe("01h 01m 01s");
    expect(formatDuration(-5)).toBe("00m");
  });
});
