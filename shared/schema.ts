import "server-only";
import type { OperationResult } from "@venore/plugin-sdk";
import type { ZammadAttribute, ZammadGroup, ZammadSchema, ZammadUser, ZammadWorkflow } from "../contracts/zammad";
import { invalidateSharedSwrCaches, sharedSwrCache } from "./snapshot-cache";
import { zammadRequest } from "./zammad-client";

// Grupos, atributos e Core Workflows mudam raramente: cache em memória por processo (shared/snapshot-cache.ts), fresco
// por 5 min; até 30 min entrega o que tem e atualiza em segundo plano; a leitura é única mesmo com várias telas pedindo
// juntas. A tela de admin tem "Recarregar do Zammad", que zera este e os outros catálogos (equipe, contas, estados,
// prioridades, calendário).
const schemaCache = sharedSwrCache<ZammadSchema>("schema", { freshMs: 5 * 60 * 1000, staleMs: 30 * 60 * 1000 });

export function clearSchemaCache(): void {
  invalidateSharedSwrCaches();
}

export async function loadSchema(options: { fresh?: boolean } = {}): Promise<OperationResult<ZammadSchema>> {
  if (options.fresh) schemaCache.invalidate();
  return schemaCache.get("all", fetchSchema);
}

async function fetchSchema(): Promise<OperationResult<ZammadSchema>> {
  const [groups, attributes, workflows] = await Promise.all([
    zammadRequest<ZammadGroup[]>("groups"),
    zammadRequest<ZammadAttribute[]>("object_manager_attributes"),
    zammadRequest<ZammadWorkflow[]>("core_workflows"),
  ]);
  if (!groups.success) return groups;
  if (!attributes.success) return attributes;
  if (!workflows.success) return workflows;

  const schema: ZammadSchema = {
    groups: groups.data,
    attributes: attributes.data.filter((attribute) => attribute.object === "Ticket"),
    workflows: workflows.data.filter((workflow) => workflow.object === "Ticket"),
    fetchedAt: new Date().toISOString(),
  };
  return { success: true, data: schema };
}

// Conta do Zammad com o mesmo e-mail da conta do portal (as contas são as mesmas nos dois sistemas).
// A conta é lida em TODA tela (é quem pede). Cache em memória de 5 min, só para contas encontradas e ativas: papéis
// e grupos novos no Zammad chegam em até 5 min; conta inexistente ou desativada é conferida de novo a cada vez
// (quem acabou de ganhar acesso não espera). Sem prazo de "antigo" (fresco = vencido): conta desativada some em 5 min,
// como antes; o ganho aqui é a leitura única quando várias telas da mesma pessoa chegam juntas.
const USER_TTL_MS = 5 * 60 * 1000;
const userCache = sharedSwrCache<ZammadUser | null>("schema.users", {
  freshMs: USER_TTL_MS,
  staleMs: USER_TTL_MS,
  isCacheable: (user) => Boolean(user?.active),
  maxEntries: 1000,
});

export async function findZammadUserByEmail(email: string): Promise<OperationResult<ZammadUser | null>> {
  const normalized = email.trim().toLowerCase();
  return userCache.get(normalized, async () => {
    const result = await zammadRequest<ZammadUser[]>(`users/search?query=${encodeURIComponent(`email:"${normalized}"`)}&limit=10`);
    if (!result.success) return result;
    const user = (Array.isArray(result.data) ? result.data : []).find((candidate) => candidate.email?.trim().toLowerCase() === normalized);
    return { success: true, data: user ?? null };
  });
}

export async function getTokenOwner(): Promise<OperationResult<ZammadUser>> {
  return zammadRequest<ZammadUser>("users/me");
}
