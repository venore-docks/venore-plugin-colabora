import { findUserByEmail, searchUsers } from "@venore/plugin-sdk/auth";
import { beginOperation, endOperation } from "@venore/plugin-sdk/observability";
import type { OperationResult } from "@venore/plugin-sdk";
import { loadDirRoles, loadDirUsers } from "../../shared/directory";
import { parsePastedEmails } from "../../shared/people-groups";
import { readerAccount } from "../../shared/report-access";
import { readReportReaderEmail, writeReportReaderEmail } from "../../shared/report-reader";
import { deleteReportViewer, insertReportViewer, isReportViewer, listReportViewers } from "../../shared/report-viewers-store";
import { failure } from "../../shared/results";
import { loadSchema } from "../../shared/schema";
import { effectiveAccess } from "../../shared/team-rules";
import type { AddViewerResult, SearchCandidatesResult, AddViewersResult, IntegrationReaderView, RemoveViewerResult, ReportAccessResult, SaveReaderResult } from "./types";

// Quem tem a flag "Relatório Geral" (v1.42.0). Só quem administra o Colabora mexe aqui (o handler confere). A flag NÃO
// muda nada no Zammad: só decide quem abre a Visão da direção; os números vêm da conta da integração.

async function audit<T>(actorId: string, useCase: string, run: () => Promise<OperationResult<T>>): Promise<OperationResult<T>> {
  const handle = beginOperation({ useCase: `colabora.${useCase}`, actor: { id: actorId, type: "user" }, kind: "write" });
  const result = await run();
  endOperation(handle, result);
  return result;
}

async function readerView(): Promise<{ reader: IntegrationReaderView | null; error: string | null }> {
  const account = await readerAccount();
  if (!account.success) return { reader: null, error: account.error.code === "reader_account_missing" ? account.error.message : "Não foi possível identificar a conta de leitura no Zammad agora." };
  const [users, roles, schema] = await Promise.all([loadDirUsers(), loadDirRoles(), loadSchema()]);
  const name = [account.data.user.firstname, account.data.user.lastname].filter(Boolean).join(" ").trim() || null;
  const activeGroups = schema.success ? schema.data.groups.filter((group) => group.active !== false) : [];
  const me = users?.find((user) => user.id === account.data.user.id);
  const access = me && roles ? effectiveAccess(me, roles) : null;
  const readable = access ? activeGroups.filter((group) => (access.get(group.id)?.size ?? 0) > 0).length : 0;
  return { reader: { configured: account.data.configured, name, email: account.data.user.email, readableSectors: readable, totalSectors: activeGroups.length }, error: null };
}

export async function listReportAccess(): Promise<ReportAccessResult> {
  const [rows, { reader, error }, readerEmail] = await Promise.all([listReportViewers(), readerView(), readReportReaderEmail()]);
  return {
    success: true,
    data: {
      viewers: rows.map((row) => ({ actorId: row.actorId, email: row.email, name: row.name, createdAt: row.createdAt.toISOString() })),
      reader,
      readerError: error,
      readerEmail,
    },
  };
}

// Cola de e-mails: dá a flag a quem tem conta aprovada no portal e informa o resto.
export async function addReportViewers(actorId: string, text: string): Promise<AddViewersResult> {
  return audit(actorId, "add-report-viewers", async () => {
    const parsed = parsePastedEmails(text);
    if (parsed.emails.length === 0 && parsed.invalid.length === 0) return failure("no_emails", "Cole ao menos um e-mail.");
    const outcome = { added: [] as string[], alreadyHave: [] as string[], notFound: [] as string[], invalid: parsed.invalid, truncated: parsed.truncated };
    for (const email of parsed.emails) {
      const found = await findUserByEmail({ email });
      if (!found.success || found.data.status !== "approved") {
        outcome.notFound.push(email);
        continue;
      }
      if (await isReportViewer(found.data.id)) {
        outcome.alreadyHave.push(found.data.email);
        continue;
      }
      await insertReportViewer({ actorId: found.data.id, email: found.data.email, name: found.data.name, addedBy: actorId });
      outcome.added.push(found.data.email);
    }
    return { success: true, data: outcome };
  });
}

export async function removeReportViewer(actorId: string, viewerId: string): Promise<RemoveViewerResult> {
  return audit(actorId, "remove-report-viewer", async () => {
    await deleteReportViewer(viewerId);
    return { success: true, data: undefined };
  });
}

// Troca a conta de leitura. Vazio volta para a conta dona do token. Uma conta que não existe é recusada na hora.
export async function saveReportReader(actorId: string, email: string): Promise<SaveReaderResult> {
  return audit(actorId, "save-report-reader", async () => {
    const saved = await writeReportReaderEmail(email);
    if (!saved.success) return saved;
    if (saved.data !== "") {
      const account = await readerAccount();
      if (!account.success) {
        await writeReportReaderEmail("");
        return failure("reader_account_missing", account.error.message);
      }
    }
    return saved;
  });
}

const SEARCH_MIN_LENGTH = 2;
const SEARCH_LIMIT = 8;

// Busca de pessoas do portal (nome ou e-mail), só contas aprovadas. O e-mail do portal é o mesmo do Zammad.
export async function searchReportCandidates(query: string): Promise<SearchCandidatesResult> {
  const text = query.trim();
  if (text.length < SEARCH_MIN_LENGTH) return { success: true, data: [] };
  const found = await searchUsers({ search: text, status: "approved", limit: SEARCH_LIMIT });
  if (!found.success) return found;
  const have = new Set((await listReportViewers()).map((row) => row.actorId));
  return { success: true, data: found.data.entries.map((user) => ({ id: user.id, name: user.name, email: user.email, alreadyHas: have.has(user.id) })) };
}

// Dá a flag a uma pessoa escolhida na busca (o id vem do navegador: confere que a conta existe e está aprovada).
export async function addReportViewerById(actorId: string, userId: string): Promise<AddViewerResult> {
  return audit(actorId, "add-report-viewer", async () => {
    const found = await searchUsers({ id: userId, limit: 1 });
    const user = found.success ? found.data.entries[0] : undefined;
    if (!user || user.id !== userId) return failure("user_not_found", "Pessoa não encontrada no portal.");
    await insertReportViewer({ actorId: user.id, email: user.email, name: user.name, addedBy: actorId });
    return { success: true, data: { email: user.email } };
  });
}
