import { getCurrentUser, searchUsers } from "@venore/plugin-sdk/auth";
import { recordAuditEvent } from "@venore/plugin-sdk/observability";
import { actAsAllowReal, actAsTargetBlock } from "../../shared/act-as";
import { failure } from "../../shared/results";
import { canActAs, canViewAs, findViewAsTarget, isPortalAdmin, readViewAs, startViewAs, stopViewAs } from "../../shared/view-as";
import type { GetViewAsStatusResult, SearchViewAsTargetsResult, StartViewAsResult, StopViewAsResult, ViewAsMode, ViewAsPerson } from "./types";

const NOT_ALLOWED = "Só quem administra o Colabora pode usar o “ver como”.";
const ACT_NOT_ALLOWED = "Você não tem a permissão “colabora.act-as” para agir em nome de outra pessoa.";

export async function getViewAsStatusHandler(): Promise<GetViewAsStatusResult> {
  const admin = await canViewAs();
  if (!admin.allowed || !admin.actorId) return { success: true, data: { canViewAs: false, canActAs: false, target: null } };
  const [session, actAllowed, me] = await Promise.all([readViewAs(admin.actorId), canActAs(), getCurrentUser()]);
  const adminName = (me.success && (me.data?.name ?? me.data?.email)) || "você";
  return {
    success: true,
    data: {
      canViewAs: true,
      canActAs: actAllowed,
      target: session
        ? { id: session.id, name: session.name, email: session.email, hasAccess: session.hasAccess, mode: session.mode, adminName, expiresAt: new Date(session.exp * 1000).toISOString() }
        : null,
    },
  };
}

// Busca no portal (nome ou e-mail), só contas aprovadas, sem a própria.
export async function searchViewAsTargetsHandler(query: string): Promise<SearchViewAsTargetsResult> {
  const admin = await canViewAs();
  if (!admin.allowed) return failure("forbidden", NOT_ALLOWED);
  const search = query.trim().slice(0, 80);
  if (search.length < 2) return { success: true, data: [] };

  const found = await searchUsers({ search, status: "approved", limit: 8 });
  if (!found.success) return found;
  const people = await Promise.all(
    found.data.entries.filter((entry) => entry.id !== admin.actorId).map((entry) => findViewAsTarget(entry.id)),
  );
  return { success: true, data: people.filter((person): person is ViewAsPerson => person !== null) };
}

// "Agir como" é checado AQUI, no servidor: permissão própria e alvo que não administra o portal (salvo a flag).
export async function startViewAsHandler(targetId: string, mode: ViewAsMode = "read"): Promise<StartViewAsResult> {
  const admin = await canViewAs();
  if (!admin.allowed || !admin.actorId) return failure("forbidden", NOT_ALLOWED);
  if (mode !== "read" && mode !== "act") return failure("invalid_mode", "Modo inválido.");
  if (targetId === admin.actorId) return failure("self", "Escolha outra pessoa: você já vê o Colabora como você.");
  if (mode === "act" && !(await canActAs())) return failure("forbidden", ACT_NOT_ALLOWED);
  const target = await findViewAsTarget(targetId);
  if (!target) return failure("not_found", "Pessoa não encontrada (ou conta não aprovada no portal).");
  if (mode === "act") {
    const blocked = actAsTargetBlock(await isPortalAdmin(target.id), actAsAllowReal());
    if (blocked) return failure("act_as_admin_target", blocked);
  }
  await startViewAs(admin.actorId, target.id, mode);
  console.info(`[colabora] ver como (${mode}): ${admin.actorId} -> ${target.id}`);
  if (mode === "act") {
    try {
      await recordAuditEvent({
        action: "colabora.act-as.start",
        actor: { id: admin.actorId, type: "user" },
        outcome: "success",
        summary: `Iniciou o modo Agir como ${target.name ?? target.email}`,
        detail: { adminActorId: admin.actorId, targetActorId: target.id },
      });
    } catch {
      console.error("[colabora] act-as: auditoria do inicio nao gravada");
    }
  }
  return { success: true, data: { ...target, mode } };
}

// Sair não exige ser admin: qualquer um pode apagar o próprio cookie.
export async function stopViewAsHandler(): Promise<StopViewAsResult> {
  await stopViewAs();
  return { success: true, data: null };
}
