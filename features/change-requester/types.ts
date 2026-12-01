import type { OperationResult } from "@venore/plugin-sdk";

export type ChangeRequesterInput = { ticketId: number; customerId: number };

export type ChangeRequesterOutcome = {
  /** Nome da pessoa que passou a ser a solicitante. */
  name: string;
  /** Quem alterou continua enxergando o chamado? (Quem o via como solicitante e não é responsável nem gestor deixa de ver.) */
  canFollow: boolean;
};

export type ChangeRequesterResult = OperationResult<ChangeRequesterOutcome>;
