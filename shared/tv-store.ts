import "server-only";
import { desc, eq, inArray, lt, max, sql } from "drizzle-orm";
import { and } from "drizzle-orm";
import { db } from "@venore/plugin-sdk";
import { colTvScreens, colTvSessions } from "../database/schema";

// Acesso ao banco das telas de TV (schema `colabora`, v1.39.0). Regras:
//   - o PIN só existe aqui como hash com sal (shared/tv-auth.ts);
//   - cada aparelho pareado tem uma sessão (só o hash do token); renovar o PIN ou desconectar apaga as sessões da tela;
//   - apagar a tela apaga as sessões (cascata).
// Testado contra Postgres em memória (PGlite) em tests/integration.

export type TvScreenRow = typeof colTvScreens.$inferSelect;
export type TvSessionRow = typeof colTvSessions.$inferSelect;

export type TvScreenInput = { name: string; groupIds: number[]; ownerEmail: string; ownerActorId: string; pinSalt: string; pinHash: string };

export type TvScreenSummary = TvScreenRow & { devices: number; lastSeenAt: Date | null };

export async function listTvScreens(): Promise<TvScreenSummary[]> {
  const screens = await db.select().from(colTvScreens).orderBy(desc(colTvScreens.createdAt));
  if (screens.length === 0) return [];
  const sessions = await db
    .select({ screenId: colTvSessions.screenId, devices: sql<number>`count(*)::int`, lastSeenAt: max(colTvSessions.lastSeenAt) })
    .from(colTvSessions)
    .where(
      inArray(
        colTvSessions.screenId,
        screens.map((screen) => screen.id),
      ),
    )
    .groupBy(colTvSessions.screenId);
  const bySession = new Map(sessions.map((row) => [row.screenId, row]));
  return screens.map((screen) => ({ ...screen, devices: bySession.get(screen.id)?.devices ?? 0, lastSeenAt: bySession.get(screen.id)?.lastSeenAt ?? null }));
}

// Todas as telas, sem contagem (conferir um PIN contra cada uma).
export async function listTvScreenRows(): Promise<TvScreenRow[]> {
  return db.select().from(colTvScreens);
}

export async function getTvScreen(id: string): Promise<TvScreenRow | null> {
  const rows = await db.select().from(colTvScreens).where(eq(colTvScreens.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function insertTvScreen(input: TvScreenInput): Promise<TvScreenRow> {
  const rows = await db.insert(colTvScreens).values(input).returning();
  return rows[0];
}

export async function updateTvScreen(id: string, changes: { name: string; groupIds: number[] }): Promise<boolean> {
  const rows = await db.update(colTvScreens).set(changes).where(eq(colTvScreens.id, id)).returning({ id: colTvScreens.id });
  return rows.length > 0;
}

// PIN novo: troca o hash e derruba todos os aparelhos pareados (quem quiser continuar digita o PIN novo).
export async function replaceTvScreenPin(id: string, pinSalt: string, pinHash: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const rows = await tx.update(colTvScreens).set({ pinSalt, pinHash, pinChangedAt: new Date() }).where(eq(colTvScreens.id, id)).returning({ id: colTvScreens.id });
    if (rows.length === 0) return false;
    await tx.delete(colTvSessions).where(eq(colTvSessions.screenId, id));
    return true;
  });
}

export async function deleteTvSessions(screenId: string): Promise<number> {
  const rows = await db.delete(colTvSessions).where(eq(colTvSessions.screenId, screenId)).returning({ id: colTvSessions.id });
  return rows.length;
}

export async function deleteTvScreen(id: string): Promise<boolean> {
  const rows = await db.delete(colTvScreens).where(eq(colTvScreens.id, id)).returning({ id: colTvScreens.id });
  return rows.length > 0;
}

export async function insertTvSession(input: { screenId: string; tokenHash: string; userAgent: string | null }): Promise<void> {
  await db.insert(colTvSessions).values(input);
}

export async function findTvSession(tokenHash: string): Promise<{ session: TvSessionRow; screen: TvScreenRow } | null> {
  const rows = await db
    .select({ session: colTvSessions, screen: colTvScreens })
    .from(colTvSessions)
    .innerJoin(colTvScreens, eq(colTvSessions.screenId, colTvScreens.id))
    .where(eq(colTvSessions.tokenHash, tokenHash))
    .limit(1);
  return rows[0] ?? null;
}

// "Visto por último" só se mexe a cada minuto (a TV busca de 30 em 30 s: não vale uma escrita por busca).
export async function touchTvSession(id: string, now: Date = new Date()): Promise<void> {
  await db
    .update(colTvSessions)
    .set({ lastSeenAt: now })
    .where(and(eq(colTvSessions.id, id), lt(colTvSessions.lastSeenAt, new Date(now.getTime() - 60_000))));
}
