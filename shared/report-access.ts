import "server-only";
import type { OperationResult } from "@venore/plugin-sdk";
import { getCurrentUser } from "@venore/plugin-sdk/auth";
import type { ZammadUser } from "../contracts/zammad";
import { isDirectorFor } from "./directory";
import { resolveRequester, type Requester } from "./requester";
import { readReportReaderEmail } from "./report-reader";
import { isReportViewer } from "./report-viewers-store";
import { failure } from "./results";
import { findZammadUserByEmail } from "./schema";
import { zammadRequest } from "./zammad-client";

// Quem lê os números do relatório (v1.42.0):
//   - Diretor Geral (papel no Zammad): lê em nome dele, como sempre;
//   - quem tem a flag "Relatório Geral" (/admin/colabora/relatorios): lê a CONTA DE LEITURA escolhida no admin (uma conta
//     só de leitura nos setores, acionada pelo X-On-Behalf-Of) ou, sem escolha, a dona do token de integração.
//     A pessoa pode nem ter conta no Zammad; só números agregados saem do servidor.
// A conta de leitura só enxerga os setores a que ela mesma tem acesso no Zammad: sem acesso aos grupos o relatório
// volta vazio, e a tela de administração avisa (features/manage-report-access).
export type ReportAccess = { reader: Requester; via: "director" | "flag" };

const READER_TTL_MS = 5 * 60 * 1000;
let cached: { at: number; user: ZammadUser } | null = null;

// A conta dona do token: `users/me` SEM `X-On-Behalf-Of`. Em cache curto (muda só se trocarem o token).
async function tokenOwner(): Promise<OperationResult<ZammadUser>> {
  if (cached && Date.now() - cached.at < READER_TTL_MS) return { success: true, data: cached.user };
  const me = await zammadRequest<ZammadUser>("users/me");
  if (!me.success) return me;
  if (!me.data?.email) return failure("integration_account_unknown", "Não foi possível identificar a conta da integração do Zammad.");
  cached = { at: Date.now(), user: me.data };
  return me;
}

// A conta que lê o relatório: a do e-mail configurado (precisa existir e estar ativa) ou, sem e-mail, a dona do token.
export async function readerAccount(): Promise<OperationResult<{ user: ZammadUser; configured: boolean }>> {
  const email = await readReportReaderEmail();
  if (email === "") {
    const owner = await tokenOwner();
    return owner.success ? { success: true, data: { user: owner.data, configured: false } } : owner;
  }
  const found = await findZammadUserByEmail(email);
  if (!found.success) return found;
  if (!found.data || !found.data.active) return failure("reader_account_missing", `A conta de leitura ${email} não existe ou está desativada no Zammad.`);
  return { success: true, data: { user: found.data, configured: true } };
}

export function integrationRequester(user: ZammadUser): Requester {
  const name = [user.firstname, user.lastname].filter(Boolean).join(" ").trim();
  return { actorId: `integration:${user.id}`, email: user.email, name: name || null, avatarMediaId: null, image: null, zammadUser: user, viewAs: null };
}

// Id do usuário logado no portal, mesmo sem conta no Zammad (nem permissão do Colabora).
export async function portalActorId(): Promise<string | null> {
  const current = await getCurrentUser();
  return current.success && current.data ? current.data.id : null;
}

export async function resolveReportAccess(): Promise<OperationResult<ReportAccess>> {
  const own = await resolveRequester();
  if (own.success && (await isDirectorFor(own.data))) return { success: true, data: { reader: own.data, via: "director" } };

  const actorId = own.success ? own.data.actorId : await portalActorId();
  if (!actorId || !(await isReportViewer(actorId))) {
    return own.success ? failure("forbidden_report", "O relatório dos setores é do Diretor Geral e de quem tem a flag Relatório Geral.") : own;
  }
  const account = await readerAccount();
  if (!account.success) return failure("report_unavailable", "Não foi possível ler os setores agora. Tente de novo em instantes.");
  return { success: true, data: { reader: integrationRequester(account.data.user), via: "flag" } };
}
