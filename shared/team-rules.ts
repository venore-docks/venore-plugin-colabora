// Quem atende o quê: grupos, agentes e equipes. Puro (sem Zammad), testado em team-rules.test.ts.
//
// No Zammad o acesso a um grupo vem do PRÓPRIO usuário (`group_ids`) e dos PAPÉIS dele (cada papel tem os
// seus `group_ids`); vale a união. Cada acesso é uma lista: full, change, read, create, overview. Só quem
// tem `full` ou `change` pode ser RESPONSÁVEL por chamados do grupo.
export type DirRole = { id: number; name?: string; permissions: string[]; groupAccess: Record<string, string[]> };
export type DirUser = { id: number; name: string; email: string | null; active: boolean; roleIds: number[]; groupAccess: Record<string, string[]> };

const OWNER_ACCESS = ["full", "change"];

export function effectiveAccess(user: DirUser, roles: DirRole[]): Map<number, Set<string>> {
  const access = new Map<number, Set<string>>();
  const add = (groups: Record<string, string[]>) => {
    for (const [groupId, kinds] of Object.entries(groups)) {
      const id = Number(groupId);
      access.set(id, new Set([...(access.get(id) ?? []), ...kinds]));
    }
  };
  add(user.groupAccess);
  for (const role of roles) if (user.roleIds.includes(role.id)) add(role.groupAccess);
  return access;
}

export function ownsGroup(access: Map<number, Set<string>>, groupId: number): boolean {
  const kinds = access.get(groupId);
  return Boolean(kinds && OWNER_ACCESS.some((kind) => kinds.has(kind)));
}

// Atende chamados: algum papel com `ticket.agent` (admin entra: admin sempre tem os dois nos papéis do FEM,
// mas vale `admin` sozinho também).
export function isStaffUser(user: DirUser, roles: DirRole[]): boolean {
  return roles.some((role) => user.roleIds.includes(role.id) && (role.permissions.includes("ticket.agent") || role.permissions.includes("admin")));
}

// Quem pode receber chamados do grupo (para alocar).
export function assigneesForGroup(groupId: number, users: DirUser[], roles: DirRole[]): DirUser[] {
  return users
    .filter((user) => user.active && isStaffUser(user, roles) && ownsGroup(effectiveAccess(user, roles), groupId))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

// Grupos que a pessoa gerencia (onde ela mesma é "dona").
export function managedGroupIds(user: DirUser, roles: DirRole[]): number[] {
  const access = effectiveAccess(user, roles);
  return [...access.keys()].filter((groupId) => ownsGroup(access, groupId)).sort((a, b) => a - b);
}

// Grupos para onde a pessoa pode TRANSFERIR um chamado (shared/sector-transfer.ts): o Zammad aceita trocar o grupo
// quando quem troca tem `create` no destino (ou `full`/`change`); só `read` é recusado (testado na FEM em 2026-12-09:
// o admin de Tecnologia, com a função "abrir chamado em todo setor", passou o chamado à Manutenção; um admin só com
// leitura na Manutenção, não).
const TRANSFER_ACCESS = ["full", "change", "create"];

export function transferableGroupIds(user: DirUser, roles: DirRole[]): number[] {
  const access = effectiveAccess(user, roles);
  return [...access.entries()]
    .filter(([, kinds]) => TRANSFER_ACCESS.some((kind) => kinds.has(kind)))
    .map(([groupId]) => groupId)
    .sort((a, b) => a - b);
}

// Dos grupos informados, os que este agente atende como responsável (para filtrar a equipe por setor).
export function memberGroupIds(user: DirUser, roles: DirRole[], groupIds: number[]): number[] {
  const access = effectiveAccess(user, roles);
  return groupIds.filter((groupId) => ownsGroup(access, groupId));
}

export type AllocationDecision =
  | { ok: true; target: number; changed: boolean }
  | { ok: false; code: "invalid_assignee"; message: string };

// ALOCAR: o destino (agente ou null = devolver à fila) precisa atender o setor do chamado. `queueOwnerId` é o
// "sem responsável" do Zammad (usuário 1). `changed` = false quando o destino já é o responsável atual.
export function resolveAllocation(input: {
  targetOwnerId: number | null;
  currentOwnerId: number | null | undefined;
  assignees: { id: number }[];
  queueOwnerId: number;
}): AllocationDecision {
  const { targetOwnerId, currentOwnerId, assignees, queueOwnerId } = input;
  let target = queueOwnerId;
  if (targetOwnerId !== null) {
    if (!assignees.some((person) => person.id === targetOwnerId)) return { ok: false, code: "invalid_assignee", message: "Essa pessoa não atende este setor." };
    target = targetOwnerId;
  }
  const current = !currentOwnerId || currentOwnerId === queueOwnerId ? queueOwnerId : currentOwnerId;
  return { ok: true, target, changed: target !== current };
}

// A equipe de quem gerencia estes grupos: agentes que respondem por algum deles.
export function teamOf(groupIds: number[], users: DirUser[], roles: DirRole[]): DirUser[] {
  return users
    .filter((user) => {
      if (!user.active || !isStaffUser(user, roles)) return false;
      const access = effectiveAccess(user, roles);
      return groupIds.some((groupId) => ownsGroup(access, groupId));
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

// Recorte da leitura do gestor: só chamados dos setores que ele atende (`groupIds` = teamFor). O Zammad devolve tudo o
// que a pessoa enxerga, e quem tem só "Criar"/"Leitura" em outro setor (ex.: a função "abrir chamado em todo setor")
// veria a fila e as contas dele. Sem setores conhecidos (diretório fora do ar, conta sem grupo) não recorta.
export function keepManagedGroups<T extends { group_id: number }>(tickets: readonly T[], groupIds: readonly number[]): T[] {
  if (groupIds.length === 0) return [...tickets];
  const managed = new Set(groupIds);
  return tickets.filter((ticket) => managed.has(ticket.group_id));
}
