import "server-only";
import type { OperationResult } from "@venore/plugin-sdk";
import { getCurrentUser } from "@venore/plugin-sdk/auth";
import type { ZammadUser } from "../contracts/zammad";
import { isDirectorFor } from "./directory";
import { resolveRequester, type Requester } from "./requester";
import { isReportViewer } from "./report-viewers-store";
import { failure } from "./results";
import { zammadRequest } from "./zammad-client";

// Quem lê os números do relatório (v1.42.0):
//   - Diretor Geral (papel no Zammad): lê em nome dele, como sempre;
//   - quem tem a flag "Relatório Geral" (/admin/colabora/relatorios): lê a CONTA DA INTEGRAÇÃO, a dona do token do plugin.
//     A pessoa pode nem ter conta no Zammad; só números agregados saem do servidor.
// A conta da integração só enxerga os setores a que ela mesma tem acesso no Zammad: sem acesso aos grupos o relatório
// volta vazio, e a tela de administração avisa (features/manage-report-access).
export type ReportAccess = { reader: Requester; via: "director" | "flag" };

const READER_TTL_MS = 5 * 60 * 1000;
let cached: { at: number; user: ZammadUser } | null = null;

// A conta dona do token: `users/me` SEM `X-On-Behalf-Of`. Em cache curto (muda só se trocarem o token).
export async function integrationAccount(): Promise<OperationResult<ZammadUser>> {
  if (cached && Date.now() - cached.at < READER_TTL_MS) return { success: true, data: cached.user };
  const me = await zammadRequest<ZammadUser>("users/me");
  if (!me.success) return me;
  if (!me.data?.email) return failure("integration_account_unknown", "Não foi possível identificar a conta da integração do Zammad.");
  cached = { at: Date.now(), user: me.data };
  return me;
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
  const account = await integrationAccount();
  if (!account.success) return failure("report_unavailable", "Não foi possível ler os setores agora. Tente de novo em instantes.");
  return { success: true, data: { reader: integrationRequester(account.data), via: "flag" } };
}
