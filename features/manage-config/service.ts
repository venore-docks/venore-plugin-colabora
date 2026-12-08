import { beginOperation, endOperation } from "@venore/plugin-sdk/observability";
import { failure } from "../../shared/results";
import { clearSchemaCache, loadSchema } from "../../shared/schema";
import { parseGroupConfig, readPeopleGroups, readWizardConfig, writeWizardConfig } from "../../shared/wizard-config";
import { clearManagerSnapshots } from "../../shared/manager-snapshot";
import { writePushConfig } from "../../shared/push-config";
import { writeTestRules } from "../../shared/test-rules";
import type { ReloadSchemaResult, SaveAppNameInput, SaveConfigResult, SaveGroupConfigInput, SaveIntroInput, SavePushConfigInput, SavePushConfigResult, SaveTestRulesInput, SaveTestRulesResult } from "./types";

export async function saveGroupConfig(actorId: string, input: SaveGroupConfigInput): Promise<SaveConfigResult> {
  const handle = beginOperation({ useCase: "colabora.save-group-config", actor: { id: actorId, type: "user" }, kind: "write" });
  const finish = (result: SaveConfigResult) => {
    endOperation(handle, result);
    return result;
  };
  if (!Number.isInteger(input.groupId) || input.groupId <= 0) return finish(failure("invalid_group", "Setor inválido."));
  const parsed = parseGroupConfig(input.config);
  if (!parsed.success) return finish(parsed);
  const [current, people] = await Promise.all([readWizardConfig(), readPeopleGroups()]);
  // A audiência só pode listar grupos de pessoas que existem.
  const known = new Set(people.map((group) => group.id));
  const audience = { ...parsed.data.audience, groupIds: [...new Set(parsed.data.audience.groupIds)].filter((id) => known.has(id)) };
  const next = { ...parsed.data, audience };
  return finish(await writeWizardConfig({ ...current, groups: { ...current.groups, [String(input.groupId)]: next } }));
}

export async function saveIntro(actorId: string, input: SaveIntroInput): Promise<SaveConfigResult> {
  const handle = beginOperation({ useCase: "colabora.save-intro", actor: { id: actorId, type: "user" }, kind: "write" });
  const current = await readWizardConfig();
  const result = await writeWizardConfig({ ...current, intro: input.intro?.trim() || null });
  endOperation(handle, result);
  return result;
}

export async function saveAppName(actorId: string, input: SaveAppNameInput): Promise<SaveConfigResult> {
  const handle = beginOperation({ useCase: "colabora.save-app-name", actor: { id: actorId, type: "user" }, kind: "write" });
  const current = await readWizardConfig();
  const result = await writeWizardConfig({ ...current, appName: input.appName?.trim() || null });
  endOperation(handle, result);
  return result;
}

// Regras de "chamado de teste" (v1.22.0). Salvar descarta a leitura da equipe em cache: as contas mudam na próxima tela.
export async function saveTestRules(actorId: string, input: SaveTestRulesInput): Promise<SaveTestRulesResult> {
  const handle = beginOperation({ useCase: "colabora.save-test-rules", actor: { id: actorId, type: "user" }, kind: "write" });
  const result = await writeTestRules(input.rules);
  if (result.success) clearManagerSnapshots();
  endOperation(handle, result);
  return result;
}

export async function reloadSchema(): Promise<ReloadSchemaResult> {
  clearSchemaCache();
  const schema = await loadSchema({ fresh: true });
  if (!schema.success) return schema;
  return { success: true, data: { fetchedAt: schema.data.fetchedAt } };
}

// Avisos push por situação (v1.32.0). O envio lê o setting a cada mudança: vale já no próximo aviso.
export async function savePushConfig(actorId: string, input: SavePushConfigInput): Promise<SavePushConfigResult> {
  const handle = beginOperation({ useCase: "colabora.save-push-config", actor: { id: actorId, type: "user" }, kind: "write" });
  const result = await writePushConfig(input.config);
  endOperation(handle, result);
  return result;
}
