import { beginOperation, endOperation } from "@venore/plugin-sdk/observability";
import { canAllocate, canCommentTicket, canWorkTicket, repliesAsRequester } from "../../shared/access-rules";
import { composeReplyBody, validateAttachments, validateReply } from "../../shared/answers";
import { childrenBlockMessage, openChildren } from "../../shared/children";
import { articleAuthorId } from "../../shared/requester-choice";
import { articleVisibleText, cleanSenderName, makeExcerpt } from "../../shared/html-text";
import { loadAgentOptions, loadArticles, loadTicketForViewer, resolveStateId } from "../../shared/own-ticket";
import { getPerson } from "../../shared/people";
import { writeAs } from "../../shared/act-as";
import type { Requester } from "../../shared/requester";
import { type ReplyOutcome, type ReplyPlan, outcomeAllowed, replyPlan, returnOptions, waitFields } from "../../shared/reply-outcome";
import { failure } from "../../shared/results";
import { loadSchema } from "../../shared/schema";
import { FLOW_STEPS, type FlowStep, customerCanReply, customerReplyBlockedMessage, flowStepOf } from "../../shared/flow";
import { loadLinkedTickets } from "../../shared/ticket-links";
import { describeState } from "../../shared/ticket-state";
import { zammadRequest } from "../../shared/zammad-client";
import { agentUpdateTicket } from "../agent-update-ticket/service";
import type { ReplyTicketInput, ReplyTicketResult } from "./types";

export async function replyTicket(requester: Requester, input: ReplyTicketInput): Promise<ReplyTicketResult> {
  const handle = beginOperation({ useCase: "colabora.reply-ticket", actor: { id: requester.actorId, type: "user" }, kind: "write" });
  const finish = (result: ReplyTicketResult) => {
    endOperation(handle, result);
    return result;
  };

  const messageError = validateReply(input.message);
  if (messageError) return finish(failure("invalid_reply", messageError));
  const attachmentError = validateAttachments(input.attachments);
  if (attachmentError) return finish(failure("invalid_attachments", attachmentError));

  const viewed = await loadTicketForViewer(requester, input.ticketId, Boolean(input.asAgent));
  if (!viewed.success) return finish(viewed);
  const { ticket, mode } = viewed.data;
  const meId = requester.zammadUser.id;
  const agentMode = mode === "agent";
  // Responde ou escreve nota: quem atende o chamado OU o gestor do setor (acompanha e orienta os agentes).
  if (agentMode && !canCommentTicket(mode, viewed.data.role, ticket.owner_id, meId)) {
    return finish(failure("not_owner", "Só quem atende o chamado ou o gestor do setor escreve aqui."));
  }
  // Fluxo da FEM: em Concluído/Não autorizado o solicitante responde pelos botões (customer-respond); em
  // Finalizado não reabre. Uma mensagem solta em Concluído cairia no gatilho de reserva "pede ajustes".
  const step = flowStepOf(ticket.state);
  // Nota interna é só do agente: no modo solicitante o campo é ignorado (nunca vira nota).
  const internal = agentMode && Boolean(input.internal);
  // A mensagem pública de quem abriu o chamado (e não o atende) é de solicitante, mesmo na visão da equipe.
  const asRequester = !internal && (!agentMode || repliesAsRequester(ticket.customer_id, ticket.owner_id, meId));
  if (asRequester && step && !customerCanReply(step)) {
    return finish(failure("reply_blocked", customerReplyBlockedMessage(step)));
  }
  // Tela antiga pode mandar uma saída do diálogo: para o solicitante ela é ignorada e a mensagem só é enviada.
  const outcome: ReplyOutcome = asRequester ? "reply" : (input.outcome ?? (input.awaitReply ? "wait" : "reply"));
  if (outcome !== "reply" && (!agentMode || internal)) {
    return finish(failure("outcome_not_allowed", "Só uma resposta da equipe ao solicitante muda o andamento do chamado."));
  }

  let quote: { author: string; excerpt: string } | null = null;
  if (input.quoteArticleId) {
    const articles = await loadArticles(requester, ticket.id, { includeInternal: agentMode });
    if (!articles.success) return finish(articles);
    const target = articles.data.find((article) => article.id === input.quoteArticleId && article.sender !== "System");
    if (!target) return finish(failure("quote_not_found", "A mensagem que você quer responder não foi encontrada."));
    // Resposta PÚBLICA não pode citar nota interna: o trecho iria por e-mail ao solicitante.
    if (target.internal && !internal) return finish(failure("quote_internal", "Notas internas só podem ser citadas em outra nota interna."));
    const mine = articleAuthorId(target) === meId;
    quote = {
      author: mine ? (requester.name ?? "Você") : cleanSenderName(target.from) || "Equipe",
      excerpt: makeExcerpt(articleVisibleText(target.body ?? "", target.content_type ?? "text/plain")) || "(anexo)",
    };
  }

  const attachments = input.attachments.map((file) => ({
    filename: file.filename,
    data: file.base64,
    "mime-type": file.mimeType || "application/octet-stream",
  }));
  const common = {
    ticket_id: ticket.id,
    subject: `Re: ${ticket.title}`.slice(0, 200),
    body: composeReplyBody(input.message, quote),
    content_type: "text/html",
    attachments,
  };

  let payload: Record<string, unknown>;
  if (asRequester) {
    payload = { ...common, type: "web", sender: "Customer", internal: false };
  } else if (internal) {
    payload = { ...common, type: "note", sender: "Agent", internal: true };
  } else {
    // Resposta do agente ao solicitante = e-mail (é o que notifica a pessoa, como no Zammad).
    const customer = await getPerson(ticket.customer_id);
    if (!customer?.email) return finish(failure("customer_without_email", "O solicitante não tem e-mail cadastrado no Zammad."));
    payload = { ...common, type: "email", sender: "Agent", internal: false, to: customer.email };
  }

  // Diálogo da resposta (v1.29.0): a resposta pública da equipe no fluxo da FEM pode iniciar a etapa (Novo → Em
  // análise, Atribuído → Em andamento), aguardar o solicitante ou concluir. As mesmas regras da tela (replyPlan).
  if (!asRequester && !internal && step) {
    const role = viewed.data.role;
    const actor = { supervisor: canAllocate(mode, role), worker: canWorkTicket(mode, ticket.owner_id, meId) };
    const [options, schema] = await Promise.all([loadAgentOptions(), loadSchema()]);
    const states = options.success ? options.data.states : [];
    const attributes = schema.success ? schema.data.attributes : [];
    const stateOf = (target: FlowStep) => states.find((state) => flowStepOf(state.name) === target);
    const returns = returnOptions(attributes);
    let children = 0;
    if (outcome === "conclude") {
      const { children: linked } = await loadLinkedTickets(requester, ticket.id);
      children = openChildren(linked.map((child) => ({ closed: describeState(child.state ?? "").closed })));
    }
    const plan = replyPlan(step, actor, { hasStep: (target) => Boolean(stateOf(target)), canReturnTo: (target) => returns.includes(target), openChildren: children });
    if (!outcomeAllowed(plan, outcome)) {
      if (outcome === "conclude" && plan?.conclude === "blocked") return finish(failure("children_open", childrenBlockMessage(children)));
      return finish(
        failure(
          "outcome_not_allowed",
          outcome === "wait" ? "Este chamado não pode aguardar o solicitante agora (precisa estar Em análise ou Em andamento)." : "Este chamado não pode ser concluído por aqui.",
        ),
      );
    }
    if (plan) return finish(await replyWithOutcome(requester, ticket.id, plan, outcome, payload, { stateOf, attributes }));
  }

  const created = await zammadRequest<{ id: number }>("ticket_articles", {
    method: "POST",
    onBehalfOf: writeAs(requester),
    timeoutMs: 45000,
    body: payload,
  });
  if (!created.success) return finish(created);

  // Resposta do SOLICITANTE em chamado encerrado = quer reabrir. O Zammad só deixa cliente usar o estado
  // "new"; se falhar, a mensagem já foi enviada (a equipe é avisada do mesmo jeito) — não é erro.
  // Só FORA do fluxo da FEM: lá o cliente nunca muda estado (os gatilhos fazem isso).
  let reopened = false;
  if (asRequester && !step && describeState(ticket.state ?? "").closed) {
    const stateId = await resolveStateId("new");
    if (stateId.success) {
      const updated = await zammadRequest(`tickets/${ticket.id}`, {
        method: "PUT",
        onBehalfOf: writeAs(requester),
        body: { state_id: stateId.data },
      });
      reopened = updated.success;
    }
  }
  return finish({ success: true, data: { reopened, waiting: false, concluded: false, movedTo: null } });
}

// Aplica a saída escolhida no diálogo da resposta.
//   1. Novo/Atribuído: a etapa base começa pelo mesmo caminho do botão (agent-update-ticket: valida a transição, preenche
//      tempo previsto e prazo exigidos, pausa o outro Em andamento do agente).
//   2. "reply": publica a resposta. "wait": UM PUT leva a resposta, Aguardando solicitante, a etapa de volta
//      (`retorno_espera`) e o início da espera (`aguardando_desde`). "conclude": UM PUT leva Concluído e a mensagem como
//      nota PÚBLICA (o aviso de "concluído" do Zammad lê #{article.body_as_text}; e-mail aqui seriam dois e-mails).
async function replyWithOutcome(
  requester: Requester,
  ticketId: number,
  plan: ReplyPlan,
  outcome: ReplyOutcome,
  payload: Record<string, unknown>,
  env: { stateOf: (step: FlowStep) => { id: number; label: string } | undefined; attributes: Parameters<typeof waitFields>[1] },
): Promise<ReplyTicketResult> {
  let movedTo: string | null = null;
  if (plan.base !== plan.from && outcome !== "conclude") {
    const baseState = env.stateOf(plan.base);
    if (!baseState) return failure("state_unavailable", `O Zammad não tem o estado “${FLOW_STEPS[plan.base].label}”.`);
    const started = await agentUpdateTicket(requester, { ticketId, stateId: baseState.id });
    if (!started.success) return started;
    movedTo = baseState.label;
  }
  // A etapa já mudou: se a mensagem falhar agora, a pessoa precisa saber que o estado ficou.
  const partial = (message: string) => (movedTo ? `O chamado passou para ${movedTo}, mas a mensagem não foi enviada: ${message}` : message);

  if (outcome === "reply") {
    const created = await zammadRequest<{ id: number }>("ticket_articles", { method: "POST", onBehalfOf: writeAs(requester), timeoutMs: 45000, body: payload });
    if (!created.success) return { success: false, error: { ...created.error, message: partial(created.error.message) } };
    return { success: true, data: { reopened: false, waiting: false, concluded: false, movedTo } };
  }

  const target = outcome === "wait" ? env.stateOf("aguardando_solicitante") : env.stateOf("concluido");
  if (!target) return failure("state_unavailable", partial(`O Zammad não tem o estado “${outcome === "wait" ? "Aguardando solicitante" : "Concluído"}”.`));
  const article: Record<string, unknown> = { ...payload };
  delete article.ticket_id;
  if (outcome === "conclude") {
    article.type = "note";
    delete article.to;
  }
  const body: Record<string, unknown> = { state_id: target.id, article, ...(outcome === "wait" ? waitFields(plan.base, env.attributes, new Date()) : {}) };
  const updated = await zammadRequest(`tickets/${ticketId}`, { method: "PUT", onBehalfOf: writeAs(requester), timeoutMs: 45000, body });
  if (!updated.success) return { success: false, error: { ...updated.error, message: partial(updated.error.message) } };
  return { success: true, data: { reopened: false, waiting: outcome === "wait", concluded: outcome === "conclude", movedTo: target.label } };
}
