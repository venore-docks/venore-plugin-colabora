import { businessSecondsBetween, type BusinessCalendar } from "./business-hours";
import type { TicketIntervalInput } from "./ticket-store";

// Dos EVENTOS de um chamado para os INTERVALOS (tempo em cada estado), v1.16.0. Puro: testado em intervals.test.ts.
//
// Cada evento abre um intervalo que vai até o evento seguinte; o último fica aberto (`endedAt` null = é o estado atual,
// o tempo dele se calcula na hora da leitura). Evento que não informa um campo herda o do anterior. Intervalos fechados
// guardam o tempo corrido (relógio) e o tempo útil (calendário do Zammad). Recalcular dá sempre o mesmo resultado.

export type IntervalEvent = {
  eventId: string;
  occurredAt: Date;
  stateId: number | null;
  stateName: string | null;
  groupId: number | null;
  ownerId: number | null;
  motivoPausa: string | null;
};

export function deriveIntervals(ticketId: number, events: readonly IntervalEvent[], calendar: BusinessCalendar): TicketIntervalInput[] {
  const ordered = [...events].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.eventId.localeCompare(b.eventId));

  // Herança: o que o evento não informa vale o que o anterior já tinha.
  let current: Omit<IntervalEvent, "eventId" | "occurredAt"> = { stateId: null, stateName: null, groupId: null, ownerId: null, motivoPausa: null };
  const filled = ordered.map((event) => {
    current = {
      stateId: event.stateId ?? current.stateId,
      stateName: event.stateName ?? current.stateName,
      groupId: event.groupId ?? current.groupId,
      ownerId: event.ownerId ?? current.ownerId,
      motivoPausa: event.motivoPausa ?? current.motivoPausa,
    };
    return { eventId: event.eventId, occurredAt: event.occurredAt, ...current };
  });
  // Sem estado conhecido não há o que medir (os eventos anteriores ao primeiro estado ficam de fora).
  const usable = filled.filter((event) => event.stateName !== null);

  const intervals: TicketIntervalInput[] = [];
  usable.forEach((event, index) => {
    const next = usable[index + 1];
    const end = next ? next.occurredAt : null;
    // Eventos no mesmo instante (um PUT muda estado e responsável de uma vez): só o último conta.
    if (end && end.getTime() <= event.occurredAt.getTime()) return;
    intervals.push({
      ticketId,
      stateId: event.stateId ?? 0,
      stateName: event.stateName as string,
      groupId: event.groupId,
      agentId: event.ownerId,
      startedAt: event.occurredAt,
      endedAt: end,
      motivoPausa: event.motivoPausa,
      notaPlugin: null,
      corridoS: end ? Math.floor((end.getTime() - event.occurredAt.getTime()) / 1000) : null,
      uteisS: end ? businessSecondsBetween(event.occurredAt, end, calendar) : null,
      eventId: event.eventId,
    });
  });
  return intervals;
}
