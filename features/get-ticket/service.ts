import { articleAuthorId, requesterChangeBlock } from "../../shared/requester-choice";
import { mergeHistory, plannerHistoryEntries, toTicketHistory, type RawHistory } from "../../shared/ticket-history";
import { formatGroupName } from "../../shared/format";
import { zammadRequest } from "../../shared/zammad-client";
import { replyPlan, returnOptions, waitOrigin } from "../../shared/reply-outcome";
import type { AgentControls, ReplyChoice, CustomerActionOption, FieldOption, LinkedTicket, StaffFlowAction, TicketAttachmentInfo, TicketHistoryEntry, TicketMessage, TimeBudget } from "../../contracts/types";
import { DEADLINE_FIELD, deadlineToLocal } from "../../shared/deadline";
import { listPluginNotes } from "../../shared/ticket-store";
import { PAUSE_DETAIL_NOTE_KIND, pauseReasonText } from "../../shared/pause-reason";
import { flattenOptions } from "../../shared/workflow";
import { childGroupOptions, childrenBlockMessage, openChildren } from "../../shared/children";
import { transferBlock, transferGroupsAllowedByZammad } from "../../shared/sector-transfer";
import { loadLinkedTickets } from "../../shared/ticket-links";
import {
  CUSTOMER_ACTIONS,
  FLOW_STEPS,
  allowedTargets,
  customerActionsFor,
  customerCanReply,
  customerMustDecide,
  customerReplyBlockedMessage,
  flowStepOf,
  PAUSE_REASON_FIELD,
  staffActionsFor,
  staffHintFor,
  type FlowStep,
} from "../../shared/flow";
import type { ZammadArticle, ZammadExpandedTicket } from "../../contracts/zammad";
import { canAllocate, canCommentTicket, canEditTicket, canSetEstimate, canSetPriority, canWorkTicket, isUnassigned, repliesAsRequester, type StaffRole, type ViewerMode } from "../../shared/access-rules";
import { ESTIMATE_FIELD, estimateLabel, estimateOptions, type EstimateOption } from "../../shared/estimate";
import { loadSchema } from "../../shared/schema";
import { assigneesFor, managedGroupsFor, transferTargetsFor } from "../../shared/directory";
import { resolveAvatars } from "../../shared/avatars";
import { articleToText, cleanSenderName, extractFormAnswers, extractReplyQuote, makeExcerpt } from "../../shared/html-text";
import { canManageTicketState, loadAgentOptions, loadArticles, loadTicketForViewer } from "../../shared/own-ticket";
import { getPeople, getPerson } from "../../shared/people";
import { loadTicketTags } from "../../shared/ticket-tags";
import type { Requester } from "../../shared/requester";
import { requesterRepliedAfterAgent } from "../../shared/requester-reply";
import { buildStageTimers } from "../../shared/stage-timers";
import { buildTimeBudget, effortFromHistory } from "../../shared/time-budget";
import { loadBusinessCalendar } from "../../shared/calendar";
import { serializeCalendar, type SerializedCalendar } from "../../shared/business-hours";
import { syncTicketTimers } from "../../shared/timer-sync";
import { describeState, isAwaitingYou } from "../../shared/ticket-state";
import { priorityLabel } from "../../shared/ticket-options";
import type { GetTicketInput, GetTicketResult } from "./types";

export function attachmentHref(ticketId: number, articleId: number, attachmentId: number): string {
  return `/api/colabora/tickets/${ticketId}/articles/${articleId}/attachments/${attachmentId}`;
}

const SAFE_IMAGE = /^image\/(png|jpe?g|gif|webp|bmp)$/i;

type MessageContext = { requester: Requester; avatars: Map<number, string>; customerId: number; mode: ViewerMode };

function toMessage(article: ZammadArticle, context: MessageContext): TicketMessage {
  const { requester, avatars, customerId, mode } = context;
  const authorId = articleAuthorId(article);
  const mine = authorId === requester.zammadUser.id;
  const system = article.sender === "System";
  const isHtml = (article.content_type ?? "").toLowerCase().includes("html");
  // Citação ("Responder") vale em qualquer mensagem escrita pelo portal: da pessoa ou do agente no app.
  const quoted = isHtml ? extractReplyQuote(article.body ?? "") : { html: article.body ?? "", quote: null };
  const split = isHtml ? extractFormAnswers(quoted.html) : { html: quoted.html, answers: [] };
  const attachments: TicketAttachmentInfo[] = (article.attachments ?? []).map((file) => {
    const mime = String(file.preferences?.["Content-Type"] ?? file.preferences?.["Mime-Type"] ?? "");
    return {
      id: file.id,
      filename: file.filename,
      size: Number(file.size) || 0,
      isImage: SAFE_IMAGE.test(mime),
      href: attachmentHref(article.ticket_id, article.id, file.id),
    };
  });
  // Na visão do agente, quem não sou eu e é o solicitante aparece como "customer"; os demais, equipe.
  const role = system ? "system" : mine ? "me" : mode === "agent" && authorId === customerId ? "customer" : "team";
  return {
    id: article.id,
    role,
    internal: Boolean(article.internal),
    authorName: mine ? "Você" : cleanSenderName(article.from) || (system ? "Sistema" : role === "customer" ? "Solicitante" : "Equipe"),
    avatarUrl: system ? null : (avatars.get(authorId) ?? null),
    text: articleToText(split.html, article.content_type ?? "text/plain"),
    quote: quoted.quote ? { ...quoted.quote, targetId: null } : null,
    answers: split.answers,
    createdAt: article.created_at,
    attachments,
  };
}

// A citação guarda autor + trecho, não o id: acha a mensagem original (anterior, cujo texto começa pelo
// trecho e cujo autor bate) para o portal poder rolar até ela. Não achou = o cartão fica sem link.
function linkQuotes(messages: TicketMessage[]): void {
  for (const message of messages) {
    if (!message.quote) continue;
    const quote = message.quote;
    const needle = quote.excerpt.replace(/…$/, "");
    const target = [...messages]
      .reverse()
      .find(
        (other) =>
          other.id < message.id &&
          (other.authorName === quote.author || other.role === "me") &&
          makeExcerpt(other.text, Number.MAX_SAFE_INTEGER).startsWith(needle),
      );
    quote.targetId = target?.id ?? null;
  }
}

async function buildAgentControls(
  ticket: ZammadExpandedTicket,
  requester: Requester,
  mode: ViewerMode,
  role: StaffRole,
  estimateChoices: EstimateOption[] | null,
  extra: { openChildren: number; childGroups: { id: number; label: string }[]; pauseReasons: FieldOption[]; hasDeadline: boolean; returnOptions: string[]; waitOrigin: FlowStep; transferAllowed: Set<number> | null },
): Promise<AgentControls | null> {
  if (mode !== "agent") return null;
  const meId = requester.zammadUser.id;
  const allocate = canAllocate(mode, role);
  const work = canWorkTicket(mode, ticket.owner_id, meId);
  const asRequester = repliesAsRequester(ticket.customer_id, ticket.owner_id, meId);
  const [options, assignees, transferTargets] = await Promise.all([
    loadAgentOptions(),
    allocate ? assigneesFor(ticket.group_id) : Promise.resolve([]),
    allocate || work ? transferTargetsFor(requester) : Promise.resolve([] as number[]),
  ]);
  // Acesso de criação no destino E o que os Core Workflows de grupo da tela de edição permitem (senão o Zammad recusa).
  const transferGroups = extra.childGroups.filter((group) => transferTargets.includes(group.id) && (extra.transferAllowed?.has(group.id) ?? true));
  const allStates = options.success ? options.data.states : [];

  // Fluxo da FEM: o seletor de estado só oferece o que esta pessoa pode fazer (como os Core Workflows na
  // tela do Zammad), e os atalhos viram botões coloridos. Fora do fluxo, a lista inteira, como antes.
  const step = flowStepOf(ticket.state);
  const actor = { supervisor: allocate, worker: work };
  let states = allStates;
  let flowActions: StaffFlowAction[] = [];
  let flowHint: string | null = null;
  let replyChoice: ReplyChoice | null = null;
  if (step) {
    const targets = allowedTargets(step, actor);
    const hasStep = (target: FlowStep) => allStates.some((state) => flowStepOf(state.name) === target);
    // Diálogo da resposta: mesma regra do servidor (reply-ticket). Só para quem escreve no chamado.
    const plan = !asRequester && canCommentTicket(mode, role, ticket.owner_id, meId)
      ? replyPlan(step, actor, { hasStep, canReturnTo: (target) => extra.returnOptions.includes(target), openChildren: extra.openChildren })
      : null;
    replyChoice = plan
      ? {
          fromLabel: FLOW_STEPS[plan.from].label,
          baseLabel: FLOW_STEPS[plan.base].label,
          wait: plan.wait,
          conclude: plan.conclude,
          concludeBlocked: plan.conclude === "blocked" ? childrenBlockMessage(extra.openChildren) : null,
        }
      : null;
    states = allStates.filter((state) => state.id === ticket.state_id || targets.includes(flowStepOf(state.name) as FlowStep));
    flowActions = staffActionsFor(step, actor, extra.waitOrigin).flatMap((action) => {
      const state = allStates.find((candidate) => flowStepOf(candidate.name) === action.target);
      // Pausar: o diálogo pede o motivo (opções do campo `motivo_pausa` do Zammad).
      const choice = action.target === "em_pausa" && extra.pauseReasons.length > 0 ? { field: PAUSE_REASON_FIELD, options: extra.pauseReasons } : null;
      return state ? [{ stateId: state.id, target: action.target, label: action.label, prompt: action.prompt, color: action.color, reason: action.reason, done: action.done, choice }] : [];
    });
    flowHint = staffHintFor(step, { ...actor, hasOwner: !isUnassigned(ticket.owner_id), waitOrigin: extra.waitOrigin });
    // Filho aberto bloqueia concluir o pai (o servidor também recusa, em agent-update-ticket).
    if (extra.openChildren > 0) {
      const blocked = (stateName: string) => flowStepOf(stateName) === "concluido";
      states = states.filter((state) => state.id === ticket.state_id || !blocked(state.name));
      flowActions = flowActions.filter((action) => !blocked(allStates.find((state) => state.id === action.stateId)?.name ?? ""));
      if (step === "em_andamento") flowHint = childrenBlockMessage(extra.openChildren);
    }
  }

  return {
    canWork: work,
    canAllocate: allocate,
    canEdit: canEditTicket(mode, role, ticket.owner_id, meId),
    canSetPriority: canSetPriority(mode, role),
    ownerId: isUnassigned(ticket.owner_id) ? null : ticket.owner_id,
    assignees: assignees.map((person) => ({ id: person.id, name: person.name })),
    stateId: ticket.state_id,
    priorityId: ticket.priority_id,
    states: states.map(({ id, label, tone, needsPending }) => ({ id, label, tone, needsPending })),
    priorities: options.success ? options.data.priorities.map(({ id, label }) => ({ id, label })) : [],
    inFlow: step !== null,
    flowActions,
    flowHint,
    canComment: canCommentTicket(mode, role, ticket.owner_id, meId),
    canSetEstimate: estimateChoices !== null && canSetEstimate(mode, role),
    estimateOptions: estimateChoices ?? [],
    replyChoice,
    repliesAsRequester: asRequester,
    hasDeadline: extra.hasDeadline,
    canCreateChild: work || allocate,
    childGroups: work || allocate ? extra.childGroups : [],
    canTransfer:
      transferGroups.length > 0 &&
      transferBlock({ mode, supervisor: allocate, worker: work, closed: describeState(ticket.state ?? "").closed, step }) === null,
    transferGroups,
  };
}

function toLinked(ticket: ZammadExpandedTicket, ownerNames: Map<number, string>): LinkedTicket {
  const state = describeState(ticket.state ?? "");
  return {
    id: ticket.id,
    number: String(ticket.number),
    title: ticket.title,
    group: formatGroupName(ticket.group),
    stateLabel: state.label,
    stateTone: state.tone,
    stateColor: state.color,
    closed: state.closed,
    ownerName: isUnassigned(ticket.owner_id) ? null : (ownerNames.get(ticket.owner_id as number) ?? null),
  };
}

export async function getTicket(requester: Requester, input: GetTicketInput): Promise<GetTicketResult> {
  const viewed = await loadTicketForViewer(requester, input.ticketId, Boolean(input.asAgent));
  if (!viewed.success) return viewed;
  const { ticket, mode, role } = viewed.data;
  const articles = await loadArticles(requester, input.ticketId, { includeInternal: mode === "agent" });
  if (!articles.success) return articles;

  const state = describeState(ticket.state ?? "");
  const avatars = await resolveAvatars(
    requester,
    articles.data.filter((article) => article.sender !== "System").map((article) => articleAuthorId(article)),
  ).catch(() => new Map<number, string>());
  // Mensagem de sistema (ex.: "e-mail não enviado") é ruído interno; fica de fora.
  const messages = articles.data
    .map((article) => toMessage(article, { requester, avatars, customerId: ticket.customer_id, mode }))
    .filter((message) => message.role !== "system");
  linkQuotes(messages);

  const meId = requester.zammadUser.id;
  // Tempo previsto: opções do campo do Zammad (schema em cache). Sem o campo, a função some.
  const schema = await loadSchema();
  const estimateChoices = schema.success ? estimateOptions(schema.data.attributes) : null;
  const raw = ticket as unknown as Record<string, unknown>;
  const estimateValue = raw[ESTIMATE_FIELD];
  // Tempo previsto: só a equipe vê (no Zammad, o campo fica oculto para o cliente).
  const estimate =
    estimateChoices && mode === "agent"
      ? { value: estimateValue === null || estimateValue === undefined || estimateValue === "" ? null : String(estimateValue), label: estimateLabel(estimateChoices, estimateValue) }
      : null;
  const attributes = schema.success ? schema.data.attributes : [];
  const hasDeadline = attributes.some((attribute) => attribute.name === DEADLINE_FIELD && attribute.active);
  const deadlineLocal = hasDeadline ? deadlineToLocal(raw[DEADLINE_FIELD]) : null;
  const deadline = deadlineLocal ? { iso: new Date(String(raw[DEADLINE_FIELD])).toISOString(), local: deadlineLocal } : null;
  const pauseReasons = flattenOptions(attributes.find((attribute) => attribute.name === PAUSE_REASON_FIELD)?.data_option?.options).filter((option) => option.value !== "");
  const pauseValue = raw[PAUSE_REASON_FIELD];
  const pauseLabels = new Map(pauseReasons.map((option) => [option.value, option.label]));
  // Vínculos pai/filho: só na visão da equipe (os filhos são internos; o solicitante do pai não os vê).
  const links = mode === "agent" ? await loadLinkedTickets(ticket.id) : { parent: null, children: [] };
  const linkedOwners = await getPeople(
    [links.parent, ...links.children].flatMap((linked) => (linked && !isUnassigned(linked.owner_id) ? [linked.owner_id as number] : [])),
  );
  const ownerNames = new Map([...linkedOwners].map(([id, person]) => [id, person.name]));
  const children = links.children.map((child) => toLinked(child, ownerNames));
  const parentLinked = links.parent ? toLinked(links.parent, ownerNames) : null;
  const open = openChildren(children);
  const childGroups = schema.success ? childGroupOptions(schema.data.groups, ticket.group_id) : [];
  const transferAllowed = schema.success ? transferGroupsAllowedByZammad(schema.data, requester.zammadUser.role_ids) : null;

  const [requesterPerson, ownerPerson, agent, canClose, tags, history, pluginRead, managedGroups] = await Promise.all([
    ticket.customer_id === meId ? Promise.resolve(null) : getPerson(ticket.customer_id),
    ticket.owner_id && ticket.owner_id !== meId ? getPerson(ticket.owner_id) : Promise.resolve(null),
    buildAgentControls(ticket, requester, mode, role, estimateChoices, { openChildren: open, childGroups, pauseReasons, hasDeadline, returnOptions: returnOptions(attributes), waitOrigin: waitOrigin(raw), transferAllowed }),
    canManageTicketState(requester),
    // Tags são da equipe (marcas internas do fluxo): o solicitante não as vê.
    mode === "agent" ? loadTicketTags(requester, [ticket]).then((found) => found.get(ticket.id) ?? []) : Promise.resolve([] as string[]),
    // Histórico do Zammad (exige papel de agente): só na visão da equipe.
    mode === "agent" ? loadHistory(requester, ticket, estimateChoices) : Promise.resolve(null),
    // Notas do plugin (banco do Colabora): só a equipe; banco indisponível não derruba a tela.
    mode === "agent" ? loadPluginNotes(ticket.id) : Promise.resolve({ notes: [], pauseDetail: null }),
    // Grupos que a pessoa atende: só neles ela troca o solicitante (a mesma regra vale no servidor).
    managedGroupsFor(requester),
  ]);
  // Cronômetros por etapa: só a equipe (o solicitante nunca os recebe). Gestor, admin e agente veem todas as etapas e o
  // total do chamado (v1.26.1; antes o agente via só as etapas do trabalho dele).
  const stageTimers =
    mode === "agent" && agent && history
      ? buildStageTimers({ history, createdAt: ticket.created_at, currentStep: state.step, closed: state.closed, now: new Date(), scope: "all" })
      : null;
  // Tempo e prazo (v1.19.0): só a equipe, nas etapas de atendimento. O consumo do previsto vem do histórico (só Em
  // andamento, horas úteis); sem histórico, o prazo continua valendo e o consumo fica desconhecido.
  let timeBudget: TimeBudget | null = null;
  let timeCalendar: SerializedCalendar | null = null;
  if (mode === "agent" && agent && !state.closed) {
    const calendar = await loadBusinessCalendar();
    const now = new Date();
    timeBudget = buildTimeBudget({
      step: state.step,
      estimateKey: estimateValue,
      estimateLabel: estimate?.label ?? null,
      deadline: deadline?.iso ?? null,
      effort: history ? effortFromHistory({ history, createdAt: ticket.created_at, currentStep: state.step, now, calendar }) : null,
      now,
      calendar,
    });
    if (timeBudget) timeCalendar = serializeCalendar(calendar);
  }
  const unassigned = !ticket.owner_id || ticket.owner_id === 1;
  // Quem ABRIU o chamado decide sobre a entrega, mesmo sendo da equipe (gestor/agente que abriu o próprio
  // chamado vê o chamado na visão de equipe, mas continua sendo o solicitante).
  const isRequesterView = ticket.customer_id === meId;
  const customerActions: CustomerActionOption[] = isRequesterView
    ? customerActionsFor(state.step).map((key) => {
        const info = CUSTOMER_ACTIONS[key];
        return { key, label: info.label, prompt: info.prompt, color: info.color, reasonRequired: info.reasonRequired };
      })
    : [];
  const canReply = !state.step || customerCanReply(state.step);

  return {
    success: true,
    data: {
      history,
      stageTimers,
      timeBudget,
      timeCalendar,
      id: ticket.id,
      number: String(ticket.number),
      title: ticket.title,
      group: formatGroupName(ticket.group),
      stateLabel: state.label,
      stateTone: state.tone,
      stateColor: state.color,
      closed: state.closed,
      flowStep: state.step,
      waitOrigin: state.step === "aguardando_solicitante" ? waitOrigin(raw) : null,
      flowHint: state.step ? FLOW_STEPS[state.step].hint : null,
      customerActions,
      customerCanReply: canReply,
      customerReplyBlocked: canReply ? null : customerReplyBlockedMessage(state.step),
      awaitingYou: isAwaitingYou(ticket, state.closed) || (isRequesterView && customerMustDecide(state.step)),
      // Pela conversa (os artigos estão aqui): só mensagem do solicitante DEPOIS da última resposta pública da equipe, sem
      // contar a abertura, e nunca em chamado que o próprio responsável abriu ou que aguarda o solicitante.
      customerWaiting:
        !state.closed &&
        requesterRepliedAfterAgent(messages, { awaitingRequester: state.step === "aguardando_solicitante", ownerIsRequester: ticket.owner_id === ticket.customer_id }),
      canClose,
      createdAt: ticket.created_at,
      updatedAt: ticket.updated_at,
      priorityLabel: priorityLabel(ticket.priority ?? ""),
      viewer: mode,
      requester:
        ticket.customer_id === meId
          ? { name: requester.name ?? requester.email, email: requester.email }
          : { name: requesterPerson?.name ?? "Solicitante", email: requesterPerson?.email ?? null },
      owner: unassigned ? null : { name: ticket.owner_id === meId ? "Você" : (ownerPerson?.name ?? "Responsável") },
      canChangeRequester: requesterChangeBlock({ mode, ticketGroupId: ticket.group_id, managedGroupIds: managedGroups, closed: state.closed }) === null,
      assignedToMe: ticket.owner_id === meId,
      agent,
      tags,
      estimate,
      deadline,
      pauseReason: mode === "agent" && flowStepOf(ticket.state) === "em_pausa" && pauseValue ? pauseReasonText(String(pauseValue), pauseLabels, pluginRead.pauseDetail) : null,
      pluginNotes: pluginRead.notes,
      parent: parentLinked,
      children,
      openChildren: open,
      messages,
    },
  };
}

// Notas do plugin para a tela e, à parte, a razão escrita do último "Outro" (a mais recente desse tipo). A razão aparece
// na linha "Motivo da pausa", não entre as notas.
async function loadPluginNotes(ticketId: number): Promise<{ notes: { text: string; createdAt: string }[]; pauseDetail: string | null }> {
  try {
    // Cada tipo aparece num lugar: as interrupções na lista, a razão do "Outro" junto do motivo da pausa. Os eventos do
    // Planner (tipo "planner") ficam no Histórico (loadHistory).
    const [notes, detail] = await Promise.all([listPluginNotes(ticketId, "interrupted", 5), listPluginNotes(ticketId, PAUSE_DETAIL_NOTE_KIND, 1)]);
    return {
      notes: notes.map((note) => ({ text: note.note, createdAt: note.createdAt.toISOString() })),
      pauseDetail: detail[0]?.note ?? null,
    };
  } catch {
    console.warn(`[colabora] notas do plugin indisponiveis (chamado ${ticketId})`);
    return { notes: [], pauseDetail: null };
  }
}

// Histórico do chamado (ver shared/ticket-history.ts). Falha de leitura não derruba a tela: a seção some.
async function loadHistory(requester: Requester, ticket: ZammadExpandedTicket, estimateChoices: EstimateOption[] | null): Promise<TicketHistoryEntry[] | null> {
  const result = await zammadRequest<RawHistory>(`ticket_history/${ticket.id}`, { onBehalfOf: requester.email });
  if (!result.success) return null;
  // Registro dos cronômetros (v1.16.0): cada leitura da equipe grava os eventos novos e recalcula os intervalos. Banco
  // fora do ar não derruba a tela.
  try {
    await syncTicketTimers(requester, ticket, result.data);
  } catch {
    console.warn(`[colabora] nao registrou os cronometros do chamado ${ticket.id}`);
  }
  const estimateLabels = Object.fromEntries((estimateChoices ?? []).map((option) => [option.value, option.label]));
  // Eventos do Planner (planner criado, tarefa ligada, concluída…): guardados pelo Colabora, entram na mesma linha do
  // tempo. Banco fora do ar: o histórico do Zammad aparece sem eles.
  const plannerNotes = await listPluginNotes(ticket.id, "planner", 200).catch(() => []);
  return mergeHistory(toTicketHistory(result.data, { estimateField: ESTIMATE_FIELD, estimateLabels }), plannerHistoryEntries(plannerNotes));
}
