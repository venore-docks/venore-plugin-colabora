import { describe, expect, it } from "vitest";
import type { TimeBudget } from "../contracts/types";
import type { BusinessCalendar } from "./business-hours";
import { SCALE_MAX, TV_BUCKETS, alertCounts, badgeLabel, bucketCards, cardAlert, settleScale, sortTvCards, tvBucketOf, type TvCard } from "./tv-board";
import { QUEUE_BUCKETS } from "./queue-buckets";

// Expediente 24 h por dia, todos os dias: as horas úteis viram horas corridas e a conta fica fácil de conferir.
const ALL_DAY = { active: true, timeframes: [["00:00", "24:00"]] as [string, string][] };
const CALENDAR: BusinessCalendar = {
  timezone: "America/Sao_Paulo",
  businessHours: { sun: ALL_DAY, mon: ALL_DAY, tue: ALL_DAY, wed: ALL_DAY, thu: ALL_DAY, fri: ALL_DAY, sat: ALL_DAY },
  holidays: new Set(),
};

const NOW = new Date("2026-12-10T15:00:00-03:00");
const iso = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60_000).toISOString();

function card(partial: Partial<TvCard> & { id: number }): TvCard {
  return { number: String(37000 + partial.id), title: `Chamado ${partial.id}`, stage: "andamento", stateLabel: "Em andamento", color: "primary", ownerName: "Marina", createdAt: iso(600), since: iso(120), budget: null, ...partial };
}

function budget(partial: Partial<TimeBudget>): TimeBudget {
  return { measuredAt: NOW.toISOString(), step: "em_andamento", stepSince: iso(120), estimateS: null, estimateLabel: null, usedS: null, deadline: null, deadlineLeftS: null, ...partial };
}

describe("buckets", () => {
  it("toda etapa aberta cai em exatamente um bucket; Finalizado fica de fora", () => {
    const open = QUEUE_BUCKETS.map((b) => b.key).filter((key) => key !== "abertos" && key !== "finalizado");
    for (const key of open) expect(tvBucketOf(key as never), key).not.toBeNull();
    expect(tvBucketOf("finalizado")).toBeNull();
    const all = TV_BUCKETS.flatMap((bucket) => bucket.stages);
    expect(new Set(all).size).toBe(all.length);
  });

  it("agrupa por de quem é a vez", () => {
    expect(tvBucketOf("novo")).toBe("decisao");
    expect(tvBucketOf("autorizado")).toBe("decisao");
    expect(tvBucketOf("andamento")).toBe("atendimento");
    expect(tvBucketOf("pausa")).toBe("atendimento");
    expect(tvBucketOf("outros")).toBe("atendimento");
    expect(tvBucketOf("aguardando")).toBe("retorno");
    expect(tvBucketOf("nao_autorizado")).toBe("retorno");
    expect(tvBucketOf("concluido")).toBe("retorno");
  });

  it("bucketCards separa os cartões e ignora os encerrados", () => {
    const out = bucketCards([card({ id: 1, stage: "novo" }), card({ id: 2, stage: "andamento" }), card({ id: 3, stage: "concluido" }), card({ id: 4, stage: "finalizado" })]);
    expect(out.decisao.map((c) => c.id)).toEqual([1]);
    expect(out.atendimento.map((c) => c.id)).toEqual([2]);
    expect(out.retorno.map((c) => c.id)).toEqual([3]);
  });

  it("o selo encurta o único estado longo", () => {
    expect(badgeLabel("Aguardando solicitante")).toBe("Aguardando");
    expect(badgeLabel("Em andamento")).toBe("Em andamento");
  });
});

describe("sinal do cartão", () => {
  it("prazo vencido: vermelho, com há quanto tempo", () => {
    const late = card({ id: 1, budget: budget({ deadline: iso(90), deadlineLeftS: 0 }) });
    const alert = cardAlert(late, CALENDAR, NOW);
    expect(alert.kind).toBe("late");
    expect(alert.text).toBe("venceu há 01h 30m");
  });

  it("em risco: previsto maior do que cabe até o prazo", () => {
    const risky = card({ id: 2, budget: budget({ estimateS: 8 * 3600, usedS: 1 * 3600, deadline: new Date(NOW.getTime() + 2 * 3600_000).toISOString(), deadlineLeftS: 2 * 3600 }) });
    expect(cardAlert(risky, CALENDAR, NOW)).toEqual({ kind: "risk", text: "em risco" });
  });

  it("Novo que chegou há pouco pisca; depois de 10 min vira só o tempo", () => {
    const fresh = card({ id: 3, stage: "novo", createdAt: iso(4), since: iso(4) });
    expect(cardAlert(fresh, CALENDAR, NOW)).toEqual({ kind: "fresh", text: "há 4 min" });
    const old = card({ id: 4, stage: "novo", createdAt: iso(30), since: iso(30) });
    expect(cardAlert(old, CALENDAR, NOW)).toEqual({ kind: null, text: "há 30 min" });
  });

  it("sem prazo nem registro, só mostra o tempo no estado", () => {
    expect(cardAlert(card({ id: 5, since: iso(180) }), CALENDAR, NOW)).toEqual({ kind: null, text: "há 3 h" });
  });

  it("conta só vencidos e em risco", () => {
    const cards = [
      card({ id: 1, budget: budget({ deadline: iso(10), deadlineLeftS: 0 }) }),
      card({ id: 2, budget: budget({ deadline: iso(20), deadlineLeftS: 0 }) }),
      card({ id: 3, budget: budget({ estimateS: 8 * 3600, usedS: 0, deadline: new Date(NOW.getTime() + 3600_000).toISOString(), deadlineLeftS: 3600 }) }),
      card({ id: 4 }),
    ];
    expect(alertCounts(cards, CALENDAR, NOW)).toEqual({ late: 2, risk: 1 });
  });
});

describe("ordem", () => {
  it("vencidos, em risco e recém-chegados primeiro; depois o mais antigo", () => {
    const cards = [
      card({ id: 1, createdAt: iso(100) }),
      card({ id: 2, createdAt: iso(500) }),
      card({ id: 3, createdAt: iso(300), budget: budget({ deadline: iso(5), deadlineLeftS: 0 }) }),
      card({ id: 4, stage: "novo", createdAt: iso(2), since: iso(2) }),
      card({ id: 5, createdAt: iso(200), budget: budget({ estimateS: 8 * 3600, usedS: 0, deadline: new Date(NOW.getTime() + 3600_000).toISOString(), deadlineLeftS: 3600 }) }),
    ];
    expect(sortTvCards(cards, CALENDAR, NOW).map((c) => c.id)).toEqual([3, 5, 4, 2, 1]);
  });
});

describe("regra de resize", () => {
  const MIN = 60_000;

  it("a primeira medida vale", () => {
    expect(settleScale(null, 0.6, 0)).toEqual({ scale: 0.6, since: 0 });
  });

  it("encolhe na hora", () => {
    expect(settleScale({ scale: 0.8, since: 0 }, 0.5, 10_000)).toEqual({ scale: 0.5, since: 10_000 });
  });

  it("só cresce depois de um tempo estável", () => {
    const state = { scale: 0.5, since: 0 };
    expect(settleScale(state, 0.8, 1 * MIN)).toBe(state);
    expect(settleScale(state, 0.8, 3 * MIN)).toEqual({ scale: 0.8, since: 3 * MIN });
  });

  it("encolher de novo reinicia a espera para crescer", () => {
    const shrunk = settleScale({ scale: 0.8, since: 0 }, 0.6, 2 * MIN);
    expect(settleScale(shrunk, 0.9, 4 * MIN)).toBe(shrunk);
    expect(settleScale(shrunk, 0.9, 5 * MIN).scale).toBe(0.9);
  });

  it("a escala máxima é 1", () => {
    expect(SCALE_MAX).toBe(1);
  });
});
