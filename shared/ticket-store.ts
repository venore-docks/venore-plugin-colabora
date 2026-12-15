import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, or } from "drizzle-orm";
import { db } from "@venore/plugin-sdk";
import { colPluginNotes, colPushState, colTicketEvents, colTicketIntervals, colTicketNumbers } from "../database/schema";

// Acesso ao banco do Colabora (schema `colabora`). Regras:
//   - eventos: gravação IDEMPOTENTE pela chave natural (`event_id` único). Repetido não duplica; a contagem devolvida
//     é só dos novos;
//   - intervalos: são DERIVADOS dos eventos. `replaceTicketIntervals` troca todos os de um chamado numa transação
//     (recalcular de novo dá o mesmo resultado; evento fora de ordem só muda o recálculo seguinte);
//   - notas do plugin: anotações que não vão para o Zammad (ex.: "interrompido por #N").
// Testado contra Postgres em memória (PGlite) em tests/integration.

export type TicketEventInput = {
  eventId: string;
  ticketId: number;
  occurredAt: Date;
  stateId?: number | null;
  stateName?: string | null;
  groupId?: number | null;
  ownerId?: number | null;
  motivoPausa?: string | null;
  source: "history" | "webhook" | "plugin";
};

export type TicketEventRow = typeof colTicketEvents.$inferSelect;
export type TicketIntervalInput = Omit<typeof colTicketIntervals.$inferInsert, "id">;
export type TicketIntervalRow = typeof colTicketIntervals.$inferSelect;
export type PluginNoteRow = typeof colPluginNotes.$inferSelect;

export async function saveTicketEvents(events: readonly TicketEventInput[]): Promise<number> {
  if (events.length === 0) return 0;
  const inserted = await db
    .insert(colTicketEvents)
    .values(
      events.map((event) => ({
        eventId: event.eventId,
        ticketId: event.ticketId,
        occurredAt: event.occurredAt,
        stateId: event.stateId ?? null,
        stateName: event.stateName ?? null,
        groupId: event.groupId ?? null,
        ownerId: event.ownerId ?? null,
        motivoPausa: event.motivoPausa ?? null,
        source: event.source,
      })),
    )
    .onConflictDoNothing({ target: colTicketEvents.eventId })
    .returning({ id: colTicketEvents.id });
  return inserted.length;
}

// Eventos de um chamado em ordem cronológica (empate: pela chave, para o resultado ser estável).
export async function listTicketEvents(ticketId: number): Promise<TicketEventRow[]> {
  return db.select().from(colTicketEvents).where(eq(colTicketEvents.ticketId, ticketId)).orderBy(asc(colTicketEvents.occurredAt), asc(colTicketEvents.eventId));
}

export async function replaceTicketIntervals(ticketId: number, intervals: readonly TicketIntervalInput[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(colTicketIntervals).where(eq(colTicketIntervals.ticketId, ticketId));
    if (intervals.length > 0) await tx.insert(colTicketIntervals).values(intervals.map((interval) => ({ ...interval, ticketId })));
  });
}

export async function listTicketIntervals(ticketIds: readonly number[]): Promise<TicketIntervalRow[]> {
  if (ticketIds.length === 0) return [];
  return db
    .select()
    .from(colTicketIntervals)
    .where(inArray(colTicketIntervals.ticketId, [...ticketIds]))
    .orderBy(asc(colTicketIntervals.ticketId), asc(colTicketIntervals.startedAt));
}


// Intervalos dos setores (grupos do Zammad) que terminaram desde `since` ou ainda estão abertos (o estado atual).
export async function listIntervalsByGroups(groupIds: readonly number[], since: Date): Promise<TicketIntervalRow[]> {
  if (groupIds.length === 0) return [];
  return db
    .select()
    .from(colTicketIntervals)
    .where(and(inArray(colTicketIntervals.groupId, [...groupIds]), or(isNull(colTicketIntervals.endedAt), gte(colTicketIntervals.endedAt, since))))
    .orderBy(asc(colTicketIntervals.ticketId), asc(colTicketIntervals.startedAt));
}

// Quais destes chamados já têm intervalos registrados (para saber o que ainda falta sincronizar).
export async function listRegisteredTicketIds(ticketIds: readonly number[]): Promise<number[]> {
  if (ticketIds.length === 0) return [];
  const rows = await db.selectDistinct({ ticketId: colTicketIntervals.ticketId }).from(colTicketIntervals).where(inArray(colTicketIntervals.ticketId, [...ticketIds]));
  return rows.map((row) => row.ticketId);
}

// O intervalo em aberto (o estado atual REGISTRADO) de cada um destes chamados. Comparado com o Zammad, diz quais
// registros ficaram para trás (ex.: o solicitante finalizou e ninguém abriu o chamado depois).
export async function listOpenIntervals(ticketIds: readonly number[]): Promise<TicketIntervalRow[]> {
  if (ticketIds.length === 0) return [];
  return db
    .select()
    .from(colTicketIntervals)
    .where(and(inArray(colTicketIntervals.ticketId, [...ticketIds]), isNull(colTicketIntervals.endedAt)));
}

export type PluginNoteInput = {
  ticketId: number;
  // interrupted = "Interrompido por #N"; pause_reason = razão escrita do motivo "Outro" (shared/pause-reason.ts);
  // planner = evento do plugin Planner no Histórico do chamado.
  kind: "interrupted" | "pause_reason" | "planner";
  note: string;
  relatedTicketId?: number | null;
  relatedNumber?: string | null;
  actorId?: string | null;
  actorName?: string | null;
};

export async function addPluginNote(note: PluginNoteInput): Promise<void> {
  await db.insert(colPluginNotes).values({
    ticketId: note.ticketId,
    kind: note.kind,
    note: note.note,
    relatedTicketId: note.relatedTicketId ?? null,
    relatedNumber: note.relatedNumber ?? null,
    actorId: note.actorId ?? null,
    actorName: note.actorName ?? null,
  });
}

// As mais recentes primeiro, de um tipo só (cada tipo aparece num lugar da tela).
export async function listPluginNotes(ticketId: number, kind: PluginNoteInput["kind"], limit = 20): Promise<PluginNoteRow[]> {
  return db
    .select()
    .from(colPluginNotes)
    .where(and(eq(colPluginNotes.ticketId, ticketId), eq(colPluginNotes.kind, kind)))
    .orderBy(desc(colPluginNotes.createdAt))
    .limit(limit);
}

// A anotação mais recente de um tipo, por chamado (ex.: a razão do "Outro" de cada chamado em pausa). Uma leitura só.
export async function latestPluginNotes(ticketIds: readonly number[], kind: PluginNoteInput["kind"]): Promise<Map<number, PluginNoteRow>> {
  const result = new Map<number, PluginNoteRow>();
  if (ticketIds.length === 0) return result;
  const rows = await db
    .select()
    .from(colPluginNotes)
    .where(and(inArray(colPluginNotes.ticketId, [...ticketIds]), eq(colPluginNotes.kind, kind)))
    .orderBy(desc(colPluginNotes.createdAt));
  for (const row of rows) if (!result.has(row.ticketId)) result.set(row.ticketId, row);
  return result;
}

// Texto da anotação de pausa automática.
export function interruptedNote(byNumber: string): string {
  return `Interrompido por #${byNumber}`;
}

// ---- Avisos push (v1.20.0): último retrato de cada chamado que já passou pelo aviso ------------------------------------

export type PushStateRow = typeof colPushState.$inferSelect;
export type PushStateInput = { ticketId: number; stateName: string | null; ownerId: number | null; lastArticleId: number; groupId?: number | null };

export async function getPushState(ticketId: number): Promise<PushStateRow | null> {
  const rows = await db.select().from(colPushState).where(eq(colPushState.ticketId, ticketId)).limit(1);
  return rows[0] ?? null;
}

export async function savePushState(input: PushStateInput): Promise<void> {
  const values = { stateName: input.stateName, ownerId: input.ownerId, lastArticleId: input.lastArticleId, groupId: input.groupId ?? null, updatedAt: new Date() };
  await db
    .insert(colPushState)
    .values({ ticketId: input.ticketId, ...values })
    .onConflictDoUpdate({ target: colPushState.ticketId, set: values });
}

export async function saveTicketNumber(number: string, ticketId: number): Promise<void> {
  await db.insert(colTicketNumbers).values({ number, ticketId }).onConflictDoUpdate({ target: colTicketNumbers.number, set: { ticketId } });
}

export async function getTicketIdByNumber(number: string): Promise<number | null> {
  const [row] = await db.select({ ticketId: colTicketNumbers.ticketId }).from(colTicketNumbers).where(eq(colTicketNumbers.number, number)).limit(1);
  return row?.ticketId ?? null;
}
