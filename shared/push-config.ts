import { z } from "zod";
import { getSetting, setSetting } from "@venore/plugin-sdk/settings";
import type { OperationResult } from "@venore/plugin-sdk";
import { PUSH_SETTING_KEY } from "./permissions";
import type { PushKind, PushMessage } from "./push-diff";
import { PUSH_EVENTS, type PushConfig } from "./push-events";
import { failure } from "./results";

// Quais avisos push o Colabora envia (v1.32.0). Cada situação (`PushKind`) pode ser ligada ou desligada pelo admin em
// /admin/colabora/notificacoes. Padrão: tudo ligado, para quem nunca abriu a tela. Código de SERVIDOR (lê/grava o
// setting): o catálogo para a tela fica em push-events.ts, que o componente de cliente importa.

export { PUSH_EVENTS } from "./push-events";
export type { PushAudience, PushConfig, PushEventInfo } from "./push-events";

const KINDS = PUSH_EVENTS.map((event) => event.kind) as [PushKind, ...PushKind[]];

// Guardamos só o que está DESLIGADO: situação nova (versão futura) nasce ligada sem migração.
const pushConfigSchema = z.object({ disabled: z.array(z.enum(KINDS)).max(KINDS.length) });

export const DEFAULT_PUSH_CONFIG: PushConfig = { disabled: [] };

export function parsePushConfig(value: unknown): PushConfig {
  const parsed = pushConfigSchema.safeParse(value);
  return parsed.success ? { disabled: [...new Set(parsed.data.disabled)] } : DEFAULT_PUSH_CONFIG;
}

export function isPushKindEnabled(config: PushConfig, kind: PushKind): boolean {
  return !config.disabled.includes(kind);
}

export function filterByPushConfig(messages: readonly PushMessage[], config: PushConfig): PushMessage[] {
  return messages.filter((message) => isPushKindEnabled(config, message.kind));
}

export async function readPushConfig(): Promise<PushConfig> {
  const result = await getSetting({ key: PUSH_SETTING_KEY });
  if (!result.success || !result.data) return DEFAULT_PUSH_CONFIG;
  return parsePushConfig(result.data.value);
}

export async function writePushConfig(input: unknown): Promise<OperationResult<PushConfig>> {
  const parsed = pushConfigSchema.safeParse(input);
  if (!parsed.success) return failure("invalid_push_config", "Configuração de avisos inválida.");
  const config: PushConfig = { disabled: [...new Set(parsed.data.disabled)] };
  const saved = await setSetting({ key: PUSH_SETTING_KEY, value: config });
  if (!saved.success) return saved;
  return { success: true, data: config };
}
