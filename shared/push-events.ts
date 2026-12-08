import type { PushKind } from "./push-diff";

// Catálogo dos avisos push do Colabora. Puro e SEM código de servidor: o formulário do admin (componente de cliente)
// importa daqui. Importar `push-config.ts` no cliente arrasta o SDK de settings (pg, next/headers) para o bundle e
// quebra o build.

export type PushAudience = "solicitante" | "responsavel" | "gestor";

export type PushEventInfo = { kind: PushKind; audience: PushAudience; label: string; description: string };

export type PushConfig = { disabled: PushKind[] };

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
