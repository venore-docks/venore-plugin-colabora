import type { ZammadSchema } from "../contracts/zammad";
import type { FlowStep } from "./flow";
import { allowedGroupIds } from "./workflow";

// Transferir o chamado para outro setor (v1.36.0): ex.: aberto na Tecnologia, mas é a Manutenção que executa.
// Puro: testado em sector-transfer.test.ts; vale na tela (`AgentControls.canTransfer`) e no servidor (transfer-sector).
//
//   quem       quem atende o chamado (responsável) ou o gestor/admin do setor dele, na visão da equipe;
//   quando     chamado em aberto e antes da entrega: Concluído (o solicitante está decidindo) e Finalizado não mudam;
//   destino    setor ativo e FOLHA, diferente do atual (mesma lista do "pedir a outro setor", `childGroupOptions`);
//   campos     os do setor de destino, remontados no servidor com as respostas (o que o chamado já tem vem preenchido);
//   efeito     sai do responsável (fila do setor de destino) e volta a Novo, para o gestor de lá triar; fora do fluxo
//              da FEM o estado fica como está. Motivo obrigatório, gravado como nota interna no mesmo PUT.

export const TRANSFER_REASON_MAX = 1000;

export type TransferBlockInput = {
  /** Visão da pessoa no chamado (`viewerMode`): só a equipe ("agent") transfere. */
  mode: "customer" | "agent" | null;
  supervisor: boolean;
  worker: boolean;
  closed: boolean;
  step: FlowStep | null;
};

export function transferBlock(input: TransferBlockInput): string | null {
  if (input.mode !== "agent") return "Só a equipe do setor transfere o chamado.";
  if (!input.supervisor && !input.worker) return "Só quem atende este chamado ou o gestor do setor transfere o chamado.";
  if (input.closed) return "Chamado finalizado não muda de setor.";
  if (input.step === "concluido") return "Chamado concluído aguarda a confirmação do solicitante e não muda de setor.";
  return null;
}

// Grupos que os Core Workflows da tela de EDIÇÃO deixam quem transfere escolher (null = sem restrição). O Zammad valida
// o `group_id` do PUT contra essa lista ("Invalid value for field group_id", 422). Na FEM, o workflow 29 tira os grupos
// de setor de quem tem função de cliente (inclusive a 3, que todos têm) e os 30–33 devolvem por função "<Setor> - Cliente":
// sem "Tecnologia - Cliente", Tecnologia › Suporte (19) é recusado, mesmo para quem tem acesso de criação no grupo.
export function transferGroupsAllowedByZammad(schema: Pick<ZammadSchema, "workflows" | "groups">, roleIds: number[]): Set<number> | null {
  const result = allowedGroupIds(schema.workflows, { screen: "edit", session: { roleIds }, role: "ticket.agent" }, schema.groups.map((group) => String(group.id)));
  return result.allowed === null ? null : new Set(result.allowed.map(Number));
}

export function validateTransferReason(reason: string | null | undefined): string | null {
  const text = (reason ?? "").trim();
  if (text.length === 0) return "Conte por que o chamado vai para outro setor.";
  if (text.length > TRANSFER_REASON_MAX) return `Use até ${TRANSFER_REASON_MAX} caracteres.`;
  return null;
}

// Estado depois da transferência: Novo, se o Zammad tiver o fluxo da FEM e o chamado estiver nele. Devolve o passo
// alvo (o serviço acha o id pelo nome) ou null para manter o estado.
export function transferTargetStep(current: FlowStep | null, hasNovo: boolean): FlowStep | null {
  if (!current || !hasNovo || current === "novo") return null;
  return "novo";
}

// Nota interna gravada no mesmo PUT (texto; o serviço escapa o HTML).
export function transferNote(input: { from: string; to: string; by: string; reason: string }): string {
  return `Transferido de ${input.from} para ${input.to} por ${input.by}.\nMotivo: ${input.reason.trim()}`;
}
