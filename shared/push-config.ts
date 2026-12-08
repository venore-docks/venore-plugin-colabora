import { z } from "zod";
import { getSetting, setSetting } from "@venore/plugin-sdk/settings";
import type { OperationResult } from "@venore/plugin-sdk";
import { PUSH_SETTING_KEY } from "./permissions";
import type { PushKind, PushMessage } from "./push-diff";
import { failure } from "./results";

// Quais avisos push o Colabora envia (v1.32.0). Cada situação (`PushKind`) pode ser ligada ou desligada pelo admin em
// /admin/colabora/notificacoes. Padrão: tudo ligado, para quem nunca abriu a tela. Puro, exceto ler/gravar o setting.

export type PushAudience = "solicitante" | "responsavel" | "gestor";

export type PushEventInfo = { kind: PushKind; audience: PushAudience; label: string; description: string };

// Ordem = ordem na tela, agrupada por quem recebe.
export const PUSH_EVENTS: readonly PushEventInfo[] = [
  { kind: "state", audience: "solicitante", label: "Mudança de estado", description: "O chamado avançou (em análise, concluído, não autorizado, aguardando resposta…)." },
  { kind: "reply", audience: "solicitante", label: "Resposta da equipe", description: "A equipe respondeu no chamado (notas internas nunca são enviadas)." },
  { kind: "owner_changed", audience: "solicitante", label: "Novo responsável", description: "O chamado ganhou ou trocou de responsável." },
  { kind: "assigned", audience: "responsavel", label: "Chamado atribuído", description: "Um chamado foi atribuído à pessoa por outra." },
  { kind: "unassigned", audience: "responsavel", label: "Chamado retirado", description: "O chamado passou para outra pessoa ou ficou sem responsável." },
  { kind: "owner_state", audience: "responsavel", label: "Mudança de estado", description: "Outra pessoa mudou o estado de um chamado dela." },
  { kind: "customer_reply", audience: "responsavel", label: "Resposta do solicitante", description: "O solicitante respondeu no chamado." },
  { kind: "internal_note", audience: "responsavel", label: "Nota interna", description: "Outra pessoa da equipe deixou uma nota interna." },
  { kind: "queue", audience: "gestor", label: "Chamado na fila", description: "Um chamado do setor entrou em Novo ou voltou para Reavaliação." },
];

const KINDS = PUSH_EVENTS.map((event) => event.kind) as [PushKind, ...PushKind[]];

export type PushConfig = { disabled: PushKind[] };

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
