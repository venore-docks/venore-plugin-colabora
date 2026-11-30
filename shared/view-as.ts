import "server-only";
import { cookies } from "next/headers";
import { searchUsers } from "@venore/plugin-sdk/auth";
import { authorizeActor, getUserContext } from "@venore/plugin-sdk/rbac";
import { actAsAllowReal, actAsTargetBlock } from "./act-as";
import { COLABORA_PERMISSIONS } from "./permissions";
import { signViewAs, VIEW_AS_TTL_SECONDS, verifyViewAs, type ViewAsMode } from "./view-as-token";

// "Ver como": quem administra o Colabora (`colabora.settings.manage`) vê as telas exatamente como outro usuário as
// vê — setores liberados, chamados, papel no atendimento — para testar e planejar. Dois modos:
//   - "read" (padrão): só leitura. Toda escrita é recusada (ver resolveRequester).
//   - "act" ("agir como", v1.16.0): só com `colabora.act-as`. As escritas vão ao Zammad em nome da pessoa, com as
//     guardas de shared/act-as.ts e auditoria (shared/act-as-server.ts).
// O cookie é assinado, vale 2 h e só para a sessão do admin que o criou; as permissões são conferidas de novo a cada
// request (perder `colabora.act-as` derruba a sessão de "agir como").

const COOKIE = "colabora_view_as";

function secret(): string | null {
  return process.env.COLABORA_VIEW_AS_SECRET || process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || null;
}

export type ViewAsTarget = { id: string; name: string | null; email: string; hasAccess: boolean };
export type ViewAsSession = ViewAsTarget & { mode: ViewAsMode; exp: number };

export async function canViewAs(): Promise<{ allowed: boolean; actorId: string | null }> {
  const authz = await authorizeActor(COLABORA_PERMISSIONS.settingsManage);
  return authz.authorized ? { allowed: secret() !== null, actorId: authz.actorId } : { allowed: false, actorId: null };
}

// "Agir como" exige a permissão própria (checada no SERVIDOR, a cada request), além de poder "ver como".
export async function canActAs(): Promise<boolean> {
  return (await authorizeActor(COLABORA_PERMISSIONS.actAs)).authorized;
}

// Permissões de OUTRA pessoa (authorizeActor só olha a sessão atual).
export async function userHasAnyPermission(userId: string, keys: readonly string[]): Promise<boolean> {
  const context = await getUserContext({ userId });
  if (!context.success) return false;
  return context.data.isSuperadmin || keys.some((key) => context.data.permissions.includes(key));
}

function hasColaboraAccess(userId: string): Promise<boolean> {
  return userHasAnyPermission(userId, COLABORA_PERMISSIONS.tickets);
}

// "Administrador do sistema" para a guarda do "agir como": superadmin do portal ou quem administra o Colabora / pode
// agir como. (Papel de administrador no ZAMMAD não conta: o gestor de setor costuma tê-lo e é um alvo legítimo.)
export function isPortalAdmin(userId: string): Promise<boolean> {
  return userHasAnyPermission(userId, [...COLABORA_PERMISSIONS.settingsManage, ...COLABORA_PERMISSIONS.actAs]);
}

export async function findViewAsTarget(userId: string): Promise<ViewAsTarget | null> {
  const found = await searchUsers({ id: userId, limit: 1 });
  const user = found.success ? found.data.entries.find((entry) => entry.id === userId) : undefined;
  if (!user || user.status !== "approved") return null;
  return { id: user.id, name: user.name, email: user.email, hasAccess: await hasColaboraAccess(user.id) };
}

// Quem o admin está vendo agora (null = modo desligado, token inválido/expirado ou quem pede perdeu a permissão).
export async function readViewAs(actorId: string): Promise<ViewAsSession | null> {
  const key = secret();
  if (!key) return null;
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const payload = verifyViewAs(token, key, actorId, Math.floor(Date.now() / 1000));
  if (!payload) return null;
  const admin = await canViewAs();
  if (!admin.allowed || admin.actorId !== actorId) return null;
  if (payload.mode === "act") {
    if (!(await canActAs())) return null;
    if (actAsTargetBlock(await isPortalAdmin(payload.target), actAsAllowReal())) return null;
  }
  const target = await findViewAsTarget(payload.target);
  return target ? { ...target, mode: payload.mode, exp: payload.exp } : null;
}

// Só em Server Action (cookies().set não funciona durante a renderização).
export async function startViewAs(actorId: string, targetId: string, mode: ViewAsMode): Promise<void> {
  const key = secret();
  if (!key) throw new Error("view-as sem segredo");
  const exp = Math.floor(Date.now() / 1000) + VIEW_AS_TTL_SECONDS;
  (await cookies()).set(COOKIE, signViewAs({ by: actorId, target: targetId, exp, mode }, key), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: VIEW_AS_TTL_SECONDS,
  });
}

export async function stopViewAs(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
