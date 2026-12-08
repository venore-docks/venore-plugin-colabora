import "server-only";
import { cookies } from "next/headers";
import { authorizeActor } from "@venore/plugin-sdk/rbac";
import type { RoleViewCap } from "./access-rules";
import { COLABORA_PERMISSIONS } from "./permissions";

// "Ver só com meu papel": quem administra o portal e também atende (gestor ou agente de um setor) vê o Colabora sem
// o poder de administrador — todos os setores, papel "admin" no Zammad. O cookie só RESTRINGE (ver capStaffRole) e só
// vale para quem ainda é admin do Colabora (conferido a cada leitura), então não precisa de assinatura: forjá-lo só
// tira acesso de quem o forjou.
const COOKIE = "colabora_role_view";
const TTL_SECONDS = 8 * 60 * 60;

export function parseRoleView(value: string | undefined): RoleViewCap | null {
  return value === "manager" || value === "agent" ? value : null;
}

export async function readRoleView(actorId: string): Promise<RoleViewCap | null> {
  const value = parseRoleView((await cookies()).get(COOKIE)?.value);
  if (!value) return null;
  const authz = await authorizeActor(COLABORA_PERMISSIONS.settingsManage);
  return authz.authorized && authz.actorId === actorId ? value : null;
}

// Só em Server Action.
export async function writeRoleView(cap: RoleViewCap | null): Promise<void> {
  const jar = await cookies();
  if (!cap) {
    jar.delete(COOKIE);
    return;
  }
  jar.set(COOKIE, cap, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: TTL_SECONDS });
}
