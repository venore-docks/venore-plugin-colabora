import "server-only";
import { capStaffRole, staffRoleOf, type StaffRole } from "./access-rules";
import { readRoleView } from "./role-view";
import type { Requester } from "./requester";
import { assigneesForGroup, managedGroupIds, memberGroupIds, teamOf, transferableGroupIds, type DirRole, type DirUser } from "./team-rules";
import { isDirectorRoleName } from "./sector-report";
import { failure } from "./results";
import { sharedSwrCache } from "./snapshot-cache";
import { zammadRequest } from "./zammad-client";

// Papéis, usuários e grupos do Zammad (quem atende o quê), lidos com o token da integração e guardados
// em memória por poucos minutos: mudam raramente e a conversa os consulta a cada abertura de chamado.
// Falha de leitura = vazio/"colaborador comum" (falha segura: nunca concede acesso a mais).
// Cache (shared/snapshot-cache.ts): fresco por 5 min; até 15 min entrega o que tem e atualiza em segundo plano (ninguém
// espera a recarga); e a leitura é ÚNICA, mesmo com várias telas pedindo juntas. Antes, cada tela que chegava com o
// cache vencido refazia tudo: 1 leitura de papéis + 1 busca por papel de atendimento, repetidas por tela aberta.
type ZammadRoleRaw = { id: number; name?: string; permissions?: string[]; group_ids?: Record<string, string[]> };
type ZammadUserRaw = {
  id: number;
  email?: string | null;
  firstname?: string | null;
  lastname?: string | null;
  active: boolean;
  role_ids?: number[];
  group_ids?: Record<string, string[]>;
};

const FRESH_MS = 5 * 60 * 1000;
const STALE_MS = 15 * 60 * 1000;
const SEARCH_LIMIT = 200;
const UNREADABLE = "Não foi possível ler a equipe no Zammad.";

const rolesCache = sharedSwrCache<DirRole[]>("directory.roles", { freshMs: FRESH_MS, staleMs: STALE_MS });
const usersCache = sharedSwrCache<DirUser[]>("directory.users", { freshMs: FRESH_MS, staleMs: STALE_MS });

export async function loadDirRoles(): Promise<DirRole[] | null> {
  const cached = await rolesCache.get("all", async () => {
    const result = await zammadRequest<ZammadRoleRaw[]>("roles?expand=true");
    if (!result.success) return result;
    if (!Array.isArray(result.data)) return failure("directory_unreadable", UNREADABLE);
    return { success: true, data: result.data.map((role) => ({ id: role.id, name: role.name ?? "", permissions: role.permissions ?? [], groupAccess: role.group_ids ?? {} })) };
  });
  return cached.success ? cached.data : null;
}

// A EQUIPE de atendimento (quem tem papel com ticket.agent/admin), não todos os usuários: a lista completa
// passa de 500 pessoas e leva ~10 s por página no Zammad. Uma busca por papel (≈0,5 s) em paralelo e união.
export async function loadDirUsers(): Promise<DirUser[] | null> {
  const cached = await usersCache.get("all", async () => {
    const users = await fetchDirUsers();
    return users ? { success: true, data: users } : failure("directory_unreadable", UNREADABLE);
  });
  return cached.success ? cached.data : null;
}

async function fetchDirUsers(): Promise<DirUser[] | null> {
  const roles = await loadDirRoles();
  if (!roles) return null;
  const staffRoles = roles.filter((role) => role.permissions.includes("ticket.agent") || role.permissions.includes("admin"));
  const [me, ...found] = await Promise.all([
    zammadRequest<{ id: number }>("users/me"),
    ...staffRoles.map((role) => zammadRequest<ZammadUserRaw[]>(`users/search?query=role_ids:${role.id}&limit=${SEARCH_LIMIT}`)),
  ]);
  if (found.some((result) => !result.success)) return null;
  // A conta da integração (dono do token) tem Alterar nos setores só para vincular chamados: não é da equipe.
  const integrationId = me.success ? (me.data as { id: number }).id : null;

  const byId = new Map<number, DirUser>();
  for (const result of found) {
    if (!result.success || !Array.isArray(result.data)) continue;
    for (const user of result.data) {
      if (byId.has(user.id) || user.id === integrationId) continue;
      const name = [user.firstname, user.lastname].filter(Boolean).join(" ").trim();
      byId.set(user.id, {
        id: user.id,
        name: name || user.email || `Pessoa #${user.id}`,
        email: user.email ? user.email.trim().toLowerCase() : null,
        active: user.active,
        roleIds: user.role_ids ?? [],
        groupAccess: user.group_ids ?? {},
      });
    }
  }
  return [...byId.values()];
}

// Papel da pessoa no atendimento: customer | agent | manager | admin (ver access-rules.staffRoleOf).
export async function staffRoleFor(requester: Requester): Promise<StaffRole> {
  const roles = await loadDirRoles();
  if (!roles) return "customer";
  const mine = new Set(requester.zammadUser.role_ids);
  const own = roles.filter((role) => mine.has(role.id));
  const real = staffRoleOf(
    own.map((role) => role.permissions),
    own.map((role) => role.name ?? ""),
  );
  // "Ver só com meu papel": só vale para o próprio admin (não no "ver como" de outra pessoa) e só restringe.
  return requester.viewAs ? real : capStaffRole(real, await readRoleView(requester.actorId));
}

// Quem pode receber chamados deste grupo (para o gestor alocar).
export async function assigneesFor(groupId: number): Promise<DirUser[]> {
  const [users, roles] = await Promise.all([loadDirUsers(), loadDirRoles()]);
  return users && roles ? assigneesForGroup(groupId, users, roles) : [];
}

// Gestores do setor (papel "manager" que tem o grupo como dono): quem recebe aviso de chamado novo na fila.
// Admin fica de fora (receberia de todos os setores). Falha de leitura = ninguém.
export async function managersOfGroup(groupId: number): Promise<number[]> {
  const [users, roles] = await Promise.all([loadDirUsers(), loadDirRoles()]);
  if (!users || !roles) return [];
  const rolesById = new Map(roles.map((role) => [role.id, role]));
  return assigneesForGroup(groupId, users, roles)
    .filter((user) => {
      const own = user.roleIds.map((id) => rolesById.get(id)).filter((role): role is DirRole => Boolean(role));
      return staffRoleOf(own.map((role) => role.permissions), own.map((role) => role.name ?? "")) === "manager";
    })
    .map((user) => user.id);
}

// Grupos que a pessoa atende (`full`/`change`): neles ela pode abrir chamado em nome de outra pessoa
// (shared/requester-choice.ts). Falha de leitura = nenhum (falha segura).
export async function managedGroupsFor(requester: Requester): Promise<number[]> {
  const [users, roles] = await Promise.all([loadDirUsers(), loadDirRoles()]);
  if (!users || !roles) return [];
  const me = users.find((user) => user.id === requester.zammadUser.id);
  return me && me.active ? managedGroupIds(me, roles) : [];
}

// Grupos para onde a pessoa pode transferir um chamado (`create`, `full` ou `change`). Falha de leitura = nenhum.
export async function transferTargetsFor(requester: Requester): Promise<number[]> {
  const [users, roles] = await Promise.all([loadDirUsers(), loadDirRoles()]);
  if (!users || !roles) return [];
  const me = users.find((user) => user.id === requester.zammadUser.id);
  return me && me.active ? transferableGroupIds(me, roles) : [];
}

// Os grupos que a pessoa gerencia e a equipe que responde por eles.
// `memberGroups`: para cada agente, quais dos grupos gerenciados ele atende (filtro da equipe por setor).
export type TeamForResult = { groupIds: number[]; members: DirUser[]; memberGroups: Record<number, number[]> };

export async function teamFor(requester: Requester): Promise<TeamForResult> {
  const [users, roles] = await Promise.all([loadDirUsers(), loadDirRoles()]);
  if (!users || !roles) return { groupIds: [], members: [], memberGroups: {} };
  const me = users.find((user) => user.id === requester.zammadUser.id);
  const groupIds = me ? managedGroupIds(me, roles) : [];
  const members = teamOf(groupIds, users, roles);
  const memberGroups: Record<number, number[]> = {};
  for (const member of members) memberGroups[member.id] = memberGroupIds(member, roles, groupIds);
  return { groupIds, members, memberGroups };
}

// A pessoa tem o papel "Diretor Geral" no Zammad (shared/sector-report.ts)? Falha de leitura = não (falha segura).
export async function isDirectorFor(requester: Requester): Promise<boolean> {
  const roles = await loadDirRoles();
  if (!roles) return false;
  if (!requester.viewAs && (await readRoleView(requester.actorId))) return false;
  const mine = new Set(requester.zammadUser.role_ids);
  return roles.some((role) => mine.has(role.id) && isDirectorRoleName(role.name));
}
