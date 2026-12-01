import { describe, expect, it } from "vitest";
import { FALLBACK_CALENDAR } from "./business-hours";
import { deriveIntervals } from "./intervals";
import type { RawHistory } from "./ticket-history";
import { historyToEvents, type TimerTicketRef } from "./timer-events";

// Chamado 501 aberto em 24/11/2026 10:00 (-03:00): Novo → Em análise (10:30) → atribuído a Ana e Em andamento (11:00).
const REF: TimerTicketRef = {
  ticketId: 501,
  createdAt: "2026-11-24T13:00:00.000Z",
  stateId: 8,
  stateName: "Em andamento",
  groupId: 21,
  ownerId: 7,
  stateIdByName: new Map([["novo", 1], ["em analise", 2], ["em andamento", 8]]),
  groupIdByName: new Map([["Tecnologia::Suporte", 21]]),
  ownerIdByName: new Map([["ana agente", 7]]),
};

const RAW: RawHistory = {
  history: [
    { id: 13, history_type: "updated", history_object: "Ticket", history_attribute: "state", value_from: "Em análise", value_to: "Em andamento", id_to: 8, created_at: "2026-11-24T14:00:00.000Z" },
    { id: 11, history_type: "updated", history_object: "Ticket", history_attribute: "state", value_from: "Novo", value_to: "Em análise", created_at: "2026-11-24T13:30:00.000Z" },
    { id: 12, history_type: "updated", history_object: "Ticket", history_attribute: "owner", value_from: "- -", value_to: "Ana Agente", created_at: "2026-11-24T14:00:00.000Z" },
    { id: 14, history_type: "updated", history_object: "Ticket", history_attribute: "tempo_previsto", value_from: "", value_to: "4h", created_at: "2026-11-24T14:01:00.000Z" },
    { id: 15, history_type: "created", history_object: "Ticket::Article", history_attribute: null, created_at: "2026-11-24T13:00:01.000Z" },
  ],
};

describe("historyToEvents", () => {
  const events = historyToEvents(RAW, REF);

  it("abertura + uma entrada por mudança de estado, setor ou responsável, em ordem; ignora o resto", () => {
    expect(events.map((event) => event.eventId)).toEqual(["history:created:501", "history:11", "history:12", "history:13"]);
  });

  it("cada evento leva o retrato depois da mudança (ids pelo histórico ou pelos mapas de nome)", () => {
    expect(events[0]).toMatchObject({ stateId: 1, stateName: "Novo", groupId: 21, ownerId: 1 });
    expect(events[1]).toMatchObject({ stateId: 2, stateName: "Em análise", ownerId: 1 });
    expect(events[2]).toMatchObject({ stateId: 2, ownerId: 7 });
    expect(events[3]).toMatchObject({ stateId: 8, stateName: "Em andamento", ownerId: 7 });
  });

  it("lê o formato real da API do Zammad 7.x (`type`/`object`/`attribute`)", () => {
    const real: RawHistory = {
      history: (RAW.history ?? []).map(({ history_type, history_object, history_attribute, ...rest }) => ({ ...rest, type: history_type, object: history_object, attribute: history_attribute })),
    };
    expect(historyToEvents(real, REF)).toEqual(events);
  });

  it("campo que nunca mudou vale o atual do chamado", () => {
    expect(historyToEvents({ history: [] }, REF)).toEqual([expect.objectContaining({ stateId: 8, stateName: "Em andamento", groupId: 21, ownerId: 7 })]);
  });

  it("devolver à fila grava o responsável 1 (null seria \"não informado\")", () => {
    const raw: RawHistory = { history: [{ id: 1, history_type: "updated", history_object: "Ticket", history_attribute: "owner", value_from: "Ana Agente", value_to: "- -", created_at: "2026-11-24T15:00:00.000Z" }] };
    const result = historyToEvents(raw, { ...REF, ownerId: null });
    expect(result.map((event) => event.ownerId)).toEqual([7, 1]);
  });
});

describe("deriveIntervals", () => {
  const rows = (events = historyToEvents(RAW, REF)) =>
    deriveIntervals(501, events.map((event) => ({ ...event, stateId: event.stateId ?? null, stateName: event.stateName ?? null, groupId: event.groupId ?? null, ownerId: event.ownerId ?? null, motivoPausa: null })), FALLBACK_CALENDAR);

  it("cada evento abre um intervalo até o seguinte; o último fica aberto", () => {
    const intervals = rows();
    expect(intervals.map((interval) => interval.stateName)).toEqual(["Novo", "Em análise", "Em andamento"]);
    expect(intervals[2]).toMatchObject({ endedAt: null, corridoS: null, uteisS: null, agentId: 7, groupId: 21 });
  });

  it("eventos no mesmo instante (um envio muda estado e responsável): só o último conta", () => {
    expect(rows().filter((interval) => interval.startedAt.toISOString() === "2026-11-24T14:00:00.000Z")).toHaveLength(1);
  });

  it("guarda o tempo corrido e o útil (9h–17h) dos intervalos fechados", () => {
    const [novo, analise] = rows();
    expect(novo).toMatchObject({ corridoS: 1800, uteisS: 1800 });
    expect(analise).toMatchObject({ corridoS: 1800, uteisS: 1800 });
  });

  it("fora do expediente conta corrido mas não útil (sábado)", () => {
    const events = [
      { eventId: "a", occurredAt: new Date("2026-11-28T13:00:00Z"), stateId: 1, stateName: "Novo", groupId: 21, ownerId: null, motivoPausa: null },
      { eventId: "b", occurredAt: new Date("2026-11-28T15:00:00Z"), stateId: 2, stateName: "Em análise", groupId: null, ownerId: null, motivoPausa: null },
    ];
    const [first, second] = deriveIntervals(9, events, FALLBACK_CALENDAR);
    expect(first).toMatchObject({ corridoS: 7200, uteisS: 0 });
    // O que o evento não informa herda do anterior (setor 21).
    expect(second.groupId).toBe(21);
  });

  it("recalcular dá o mesmo resultado", () => {
    expect(rows()).toEqual(rows([...historyToEvents(RAW, REF)].reverse()));
  });
});
