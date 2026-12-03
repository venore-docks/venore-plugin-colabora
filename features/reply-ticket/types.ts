import type { OperationResult } from "@venore/plugin-sdk";
import type { ReplyOutcome } from "../../shared/reply-outcome";
import type { TicketAttachment } from "../create-ticket/types";

// quoteArticleId: mensagem que está sendo respondida ("Responder"); o servidor lê o texto dela, o
// navegador nunca envia o trecho citado.
// asAgent / internal: só o app do agente. `internal` = nota interna (a pessoa que abriu nunca a vê).
export type ReplyTicketInput = {
  ticketId: number;
  message: string;
  attachments: TicketAttachment[];
  quoteArticleId?: number | null;
  asAgent?: boolean;
  internal?: boolean;
  // O que a resposta pública da equipe faz com o chamado (diálogo da resposta, v1.29.0; shared/reply-outcome.ts):
  // "reply" só responde (em Novo/Atribuído também inicia a etapa), "wait" aguarda o solicitante, "conclude" conclui.
  outcome?: ReplyOutcome;
  // Antigo "Enviar e aguardar resposta" (até a v1.28): o mesmo que outcome "wait".
  awaitReply?: boolean;
};
// movedTo: rótulo do estado em que o chamado ficou, quando a resposta o mudou (null = continua onde estava).
export type ReplyTicketResult = OperationResult<{ reopened: boolean; waiting: boolean; concluded: boolean; movedTo: string | null }>;
