import type { OperationResult } from "@venore/plugin-sdk";
import type { AnswerValue } from "../../contracts/types";

// Transferir o chamado para outro setor (shared/sector-transfer.ts). Os campos do setor de destino vêm do mesmo
// formulário do "pedir a outro setor" (get-child-form, modo "sector"); o servidor remonta e revalida.
export type TransferSectorInput = {
  ticketId: number;
  groupId: number;
  reason: string;
  answers?: Record<string, AnswerValue | null>;
};

export type TransferSectorOutcome = {
  /** Nome legível do setor que recebeu ("Manutenção > Elétrica"). */
  groupLabel: string;
  /** Quem transferiu continua enxergando o chamado? (Quem não atende o setor de destino deixa de ver.) */
  canFollow: boolean;
};

export type TransferSectorResult = OperationResult<TransferSectorOutcome>;
