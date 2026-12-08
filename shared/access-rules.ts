// Quem pode ver/mexer em um chamado — regra pura (sem Zammad), testada em access-rules.test.ts.
//
// Papéis (derivados dos papéis do Zammad, ver staffRoleOf):
//   customer  colaborador comum: só o que ele abriu.
//   agent     atende: vê e trabalha SÓ os chamados atribuídos a ele. Não vê a fila nem aloca.
//   manager   gestor de equipe (papel com `report`): vê a fila e a equipe dos seus grupos, aloca/realoca
//             chamados entre os agentes, acompanha estado e prioridade. Só RESPONDE o que está com ele.
//   admin     como o gestor, sobre o que a conta admin enxerga no Zammad.
// No Zammad o "sem responsável" é o usuário id 1 (system). O Zammad já limita o que cada pessoa enxerga
// aos grupos dela; aqui é a regra a mais da superfície.
export const UNASSIGNED_OWNER_ID = 1;

export type StaffRole = "customer" | "agent" | "manager" | "admin";
export type ViewerMode = "customer" | "agent";

export function isStaff(role: StaffRole): boolean {
  return role !== "customer";
}

// Gestor e admin: veem a fila, a equipe e alocam chamados.
export function isSupervisor(role: StaffRole): boolean {
  return role === "manager" || role === "admin";
}

export function isUnassigned(ownerId: number | null | undefined): boolean {
  return !ownerId || ownerId === UNASSIGNED_OWNER_ID;
}

// Papel de quem tem os papéis do Zammad com estas permissões (uma lista por papel). Admin vence gestor,
// que vence agente. Sem `ticket.agent`/`admin` em nenhum papel = colaborador comum.
// Gestor = papel com `report` OU papel com nome "<Setor> - Administrador" (convenção da FEM: o
// administrador do setor é o gestor e não precisa ter relatórios).
export const SECTOR_MANAGER_ROLE = /\s-\s*administrador\s*$/i;

export function staffRoleOf(rolePermissions: string[][], roleNames: readonly string[] = []): StaffRole {
  const all = new Set(rolePermissions.flat());
  if (all.has("admin")) return "admin";
  if (!all.has("ticket.agent")) return "customer";
  if (all.has("report")) return "manager";
  return roleNames.some((name) => SECTOR_MANAGER_ROLE.test(name)) ? "manager" : "agent";
}

// "Ver só com meu papel" (admin do portal): limita o papel real a no máximo `cap`. Nunca amplia (customer continua
// customer). Ordem: customer < agent < manager < admin.
export type RoleViewCap = "manager" | "agent";
const ROLE_RANK: Record<StaffRole, number> = { customer: 0, agent: 1, manager: 2, admin: 3 };
export function capStaffRole(real: StaffRole, cap: RoleViewCap | null): StaffRole {
  if (!cap) return real;
  return ROLE_RANK[real] > ROLE_RANK[cap] ? cap : real;
}

export type AccessInput = {
  customerId: number;
  ownerId: number | null | undefined;
  meId: number;
  role: StaffRole;
  // A superfície pede visão de agente (o app); o portal comum nunca pede.
  asAgent: boolean;
  // O setor (grupo) do chamado é um dos que a pessoa atende (acesso `full`/`change`). Só importa a gestor/admin que abriu o
  // próprio chamado: no setor dele mantém os controles; em chamado de OUTRO setor é só o solicitante.
  managesGroup?: boolean;
};

// O papel é DO CHAMADO, não da conta (v1.15.0): quem abriu o chamado e não é o responsável é o solicitante nele,
// seja qual for o papel global (agente, ou gestor/admin de OUTRO setor). Só acompanha e, em Concluído, decide. A exceção
// é o gestor/admin no PRÓPRIO setor (`managesGroup`): ao abrir um chamado do setor que administra, continua com os
// controles de gestão. Se o chamado está COM a pessoa, ela o atende normalmente.
export function viewerMode(input: AccessInput): ViewerMode | null {
  if (input.asAgent && isStaff(input.role)) {
    if (input.ownerId === input.meId) return "agent";
    // Supervisor vê o que o Zammad deixar; agente, só o que está com ele (a fila não é dele).
    if (isSupervisor(input.role) && (input.customerId !== input.meId || input.managesGroup)) return "agent";
  }
  if (input.customerId === input.meId) return "customer";
  return null;
}

// Quem abriu o chamado e não é o responsável escreve ao público como SOLICITANTE (artigo `web`/Cliente, sem o diálogo
// da resposta), mesmo sendo o gestor do setor, que mantém os controles de gestão e a nota interna. Como Agente, a
// resposta não disparava os gatilhos de volta do Zammad e o diálogo oferecia "aguardar" a própria pessoa.
export function repliesAsRequester(customerId: number, ownerId: number | null | undefined, meId: number): boolean {
  return customerId === meId && ownerId !== meId;
}

// Responder (ao solicitante ou nota) exige o chamado COM a pessoa.
export function canWorkTicket(mode: ViewerMode | null, ownerId: number | null | undefined, meId: number): boolean {
  return mode === "agent" && ownerId === meId;
}

// Alocar = atribuir a um agente, realocar, devolver à fila: só gestor/admin.
export function canAllocate(mode: ViewerMode | null, role: StaffRole): boolean {
  return mode === "agent" && isSupervisor(role);
}

// Estado e prioridade: quem trabalha o chamado ou quem o supervisiona.
export function canEditTicket(mode: ViewerMode | null, role: StaffRole, ownerId: number | null | undefined, meId: number): boolean {
  return canWorkTicket(mode, ownerId, meId) || canAllocate(mode, role);
}

// Escrever no chamado (resposta ao solicitante ou nota interna): quem atende OU o gestor do setor, que acompanha
// e orienta os chamados dos seus agentes (e os da fila) sem precisar assumi-los.
export function canCommentTicket(mode: ViewerMode | null, role: StaffRole, ownerId: number | null | undefined, meId: number): boolean {
  return canWorkTicket(mode, ownerId, meId) || canAllocate(mode, role);
}

// Prioridade (v1.15.0): só o gestor/admin muda. O agente vê a prioridade, mas não a rebaixa para ganhar prazo.
export function canSetPriority(mode: ViewerMode | null, role: StaffRole): boolean {
  return canAllocate(mode, role);
}

// Tempo previsto: só o gestor/administrador do setor define (o agente e o solicitante só veem).
export function canSetEstimate(mode: ViewerMode | null, role: StaffRole): boolean {
  return canAllocate(mode, role);
}

export function canSeeQueue(role: StaffRole): boolean {
  return isSupervisor(role);
}
