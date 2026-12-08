import type { OperationResult } from "@venore/plugin-sdk";
import type { RoleViewCap } from "../../shared/access-rules";
import { failure } from "../../shared/results";
import { readRoleView, writeRoleView } from "../../shared/role-view";
import { canViewAs } from "../../shared/view-as";

const NOT_ALLOWED = "Só quem administra o Colabora pode escolher com qual papel ver.";

// Papel atual do "ver só com meu papel" (null = visão completa de administrador).
export async function getRoleViewHandler(): Promise<OperationResult<{ canChoose: boolean; role: RoleViewCap | null }>> {
  const admin = await canViewAs();
  if (!admin.allowed || !admin.actorId) return { success: true, data: { canChoose: false, role: null } };
  return { success: true, data: { canChoose: true, role: await readRoleView(admin.actorId) } };
}

export async function setRoleViewHandler(role: string | null): Promise<OperationResult<{ role: RoleViewCap | null }>> {
  const admin = await canViewAs();
  if (!admin.allowed) return failure("forbidden", NOT_ALLOWED);
  if (role !== null && role !== "manager" && role !== "agent") return failure("invalid_role", "Papel inválido.");
  await writeRoleView(role);
  return { success: true, data: { role } };
}
