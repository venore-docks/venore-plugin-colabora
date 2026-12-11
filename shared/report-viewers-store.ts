import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@venore/plugin-sdk";
import { colReportViewers } from "../database/schema";

// Acesso ao banco de quem tem a flag "Relatório Geral" (schema `colabora`, v1.42.0). Só esta tabela: a regra de quem pode
// administrar fica no handler (settings.manage) e a de quem lê os números em shared/report-reader.ts.
export type ReportViewerRow = typeof colReportViewers.$inferSelect;
export type ReportViewerInput = { actorId: string; email: string; name: string | null; addedBy: string };

export async function listReportViewers(): Promise<ReportViewerRow[]> {
  return db.select().from(colReportViewers).orderBy(asc(colReportViewers.email));
}

export async function isReportViewer(actorId: string): Promise<boolean> {
  const rows = await db.select({ actorId: colReportViewers.actorId }).from(colReportViewers).where(eq(colReportViewers.actorId, actorId)).limit(1);
  return rows.length > 0;
}

// Idempotente: dar a flag de novo a quem já tem só atualiza e-mail e nome.
export async function insertReportViewer(input: ReportViewerInput): Promise<void> {
  await db
    .insert(colReportViewers)
    .values(input)
    .onConflictDoUpdate({ target: colReportViewers.actorId, set: { email: input.email, name: input.name } });
}

export async function deleteReportViewer(actorId: string): Promise<void> {
  await db.delete(colReportViewers).where(eq(colReportViewers.actorId, actorId));
}
