import type { OperationResult } from "@venore/plugin-sdk";
import type { AnswerValue, CreatedTicket, TicketEquipment } from "../../contracts/types";

export type TicketAttachment = { filename: string; mimeType: string; size: number; base64: string };

export type CreateTicketInput = {
  groupId: number;
  title: string;
  description: string;
  answers: Record<string, AnswerValue | null>;
  attachments: TicketAttachment[];
  /** Id no Zammad da pessoa solicitante, quando a equipe do setor abre em nome de outra pessoa; null = quem abre. */
  customerId?: number | null;
  /** Equipamentos (ids do plugin Patrimônio) lidos na abertura. Só valem em setor que pede o equipamento. */
  equipmentIds?: string[];
};

/**
 * O que o serviço usa do plugin Patrimônio (o handler entrega; null = plugin ausente ou nenhum equipamento pedido).
 * Estrutural: ver shared/patrimonio-bridge.ts.
 */
export type EquipmentPort = {
  getTicketAssets: (assetIds: unknown) => Promise<TicketEquipment[]>;
  linkTicketAssets: (input: { assetIds: unknown; ticket: { id: number; number: string; title: string } }) => Promise<unknown>;
};

export type CreateTicketResult = OperationResult<CreatedTicket>;
