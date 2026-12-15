import "server-only";
import { findUserByEmail } from "@venore/plugin-sdk/auth";
import { isNotificationsEnabled, notify } from "@venore/plugin-sdk/notifications";
import { installableAppIconUrl, isWebPushEnabled } from "@venore/plugin-sdk/web-push";
import type { ZammadArticle, ZammadExpandedTicket, ZammadUser } from "../contracts/zammad";
import { filterByPushConfig, readPushConfig } from "./push-config";
import { managersOfGroup } from "./directory";
import { articleAuthorId } from "./requester-choice";
import { articleVisibleText } from "./html-text";
import { diffForPush, snapshotOf, startingSnapshot, SYSTEM_USER_ID, ticketIdOfWrite, type PushArticle, type PushMessage, type PushTicket, type ZammadWriteInfo } from "./push-diff";
import { APP_SURFACE } from "./routes";
import { plannerStateChange } from "../features/get-planner-audience/audience";
import { loadPlannerBarrel } from "./planner-events";
import { describeState } from "./ticket-state";
import { getPushState, savePushState } from "./ticket-store";
import { zammadRequest } from "./zammad-client";

// Avisos push do Colabora (v1.20.0). Duas entradas chamam `notifyTicketChange`:
//   - o webhook do Zammad (routes/api/zammad-webhook.ts): pega o que muda direto no Zammad, inclusive os gatilhos;
//   - toda escrita feita pelo portal (`onZammadWrite` → `scheduleFromWrite`, com uma pequena espera para os gatilhos do
//     Zammad rodarem).
// As duas podem chegar para a mesma mudança: o retrato no banco (push_state) garante um aviso só. O aviso vai para a
// conta do PORTAL com o mesmo e-mail da pessoa no Zammad, em todo aparelho em que ela ativou os avisos.
// Nada aqui derruba quem chamou: erro vira log.

const APP_KEY = "colabora.app";
const RECENT_MS = 30 * 60 * 1000;
const AFTER_WRITE_DELAY_MS = 2500;
const EMAIL_TTL_MS = 10 * 60 * 1000;

const store = globalThis as typeof globalThis & {
  __colaboraPushLocks?: Map<number, Promise<void>>;
  __colaboraPushEmails?: Map<number, { at: number; email: string | null }>;
};
const locks = (store.__colaboraPushLocks ??= new Map());
const emails = (store.__colaboraPushEmails ??= new Map());

async function zammadEmail(userId: number | null | undefined): Promise<string | null> {
  if (!userId || userId === SYSTEM_USER_ID) return null;
  const cached = emails.get(userId);
  if (cached && Date.now() - cached.at < EMAIL_TTL_MS) return cached.email;
  const result = await zammadRequest<ZammadUser>(`users/${userId}`);
  const email = result.success && result.data?.email ? result.data.email.trim().toLowerCase() : null;
  emails.set(userId, { at: Date.now(), email });
  return email;
}

async function readTicket(ticketId: number, readers: readonly string[]): Promise<{ ticket: ZammadExpandedTicket; reader: string } | null> {
  for (const reader of readers) {
    const result = await zammadRequest<ZammadExpandedTicket>(`tickets/${ticketId}?expand=true`, { onBehalfOf: reader });
    if (result.success && result.data?.id) return { ticket: result.data, reader };
  }
  return null;
}

// Artigos lidos como o RESPONSÁVEL (vê as notas internas) quando há um; senão como quem conseguiu ler o chamado.
async function readArticles(ticket: ZammadExpandedTicket, fallbackReader: string): Promise<PushArticle[] | null> {
  const ownerEmail = await zammadEmail(ticket.owner_id);
  for (const reader of ownerEmail ? [ownerEmail, fallbackReader] : [fallbackReader]) {
    const result = await zammadRequest<ZammadArticle[]>(`ticket_articles/by_ticket/${ticket.id}?expand=true`, { onBehalfOf: reader });
    if (!result.success || !Array.isArray(result.data)) continue;
    return result.data.map((article) => ({
      id: article.id,
      internal: Boolean(article.internal),
      createdById: articleAuthorId(article),
      text: articleVisibleText(article.body ?? "", article.content_type ?? "text/plain"),
    }));
  }
  return null;
}

function toPushTicket(ticket: ZammadExpandedTicket): PushTicket {
  return {
    id: ticket.id,
    number: ticket.number,
    title: ticket.title,
    stateName: ticket.state,
    ownerId: ticket.owner_id,
    customerId: ticket.customer_id,
    // Sem o setor, o aviso "na fila" nunca achava os gestores (faltava desde a v1.31.0).
    groupId: ticket.group_id,
    updatedById: ticket.updated_by_id ?? null,
  };
}

async function deliver(ticketId: number, messages: readonly PushMessage[]): Promise<void> {
  if (messages.length === 0) return;
  const icon = (await installableAppIconUrl(APP_KEY).catch(() => null)) ?? undefined;
  const url = APP_SURFACE.detailById(ticketId);
  await Promise.all(
    messages.map(async (message) => {
      const email = await zammadEmail(message.recipientId);
      if (!email) return;
      const user = await findUserByEmail({ email });
      if (!user.success || !user.data?.id) return;
      // `notify` aplica o liga/desliga do admin (global e por plugin) e descarta sem erro quando desligado.
      await notify({ source: "colabora", actorId: user.data.id, title: message.title, body: message.body, url, tag: message.tag, icon });
    }),
  );
}

// Pausa ou finalização: o plugin Planner (opcional) avisa quem tem tarefa aberta deste chamado. Ele mesmo confere,
// pelo barrel do Colabora, quem pode abrir o chamado. Só na MUDANÇA de estado (o retrato anterior precisa existir).
async function tellPlanner(ticketId: number, previousState: string | null, ticket: PushTicket): Promise<void> {
  if (previousState === null) return;
  const change = plannerStateChange(describeState(previousState).step, describeState(ticket.stateName).step);
  if (!change) return;
  const planner = await loadPlannerBarrel();
  if (!planner?.onTicketStateChange) return;
  await planner.onTicketStateChange({ ticketId, change, actorEmail: await zammadEmail(ticket.updatedById) }).catch(() => 0);
}

async function processChange(ticketId: number, readers: readonly string[], pushOn: boolean): Promise<void> {
  const read = await readTicket(ticketId, readers);
  if (!read) return;
  const articles = await readArticles(read.ticket, read.reader);
  if (!articles) return;
  const ticket = toPushTicket(read.ticket);
  const stored = await getPushState(ticketId);
  const createdRecently = Date.now() - Date.parse(read.ticket.created_at) < RECENT_MS;
  const previous = stored
    ? { stateName: stored.stateName, ownerId: stored.ownerId, lastArticleId: stored.lastArticleId, groupId: stored.groupId }
    : startingSnapshot(createdRecently, articles);
  // Gestores só são buscados quando o chamado entra na fila (evita ler o diretório a cada mudança).
  const config = await readPushConfig();
  const base = filterByPushConfig(diffForPush(previous, ticket, articles, [-1]), config);
  const enteredQueue = base.some((message) => message.kind === "queue");
  const managerIds = enteredQueue && ticket.groupId ? await managersOfGroup(ticket.groupId).catch(() => []) : [];
  const messages = enteredQueue ? filterByPushConfig(diffForPush(previous, ticket, articles, managerIds), config) : base;
  // Retrato gravado ANTES de enviar: outra chamada para a mesma mudança não avisa de novo.
  await savePushState({ ticketId, ...snapshotOf(ticket, articles, previous) });
  await tellPlanner(ticketId, stored ? stored.stateName : null, ticket);
  if (pushOn) await deliver(ticketId, messages);
}

// Uma mudança por vez por chamado (webhook e escrita do portal chegam juntos). `readers`: e-mails no Zammad de quem
// pode ler o chamado (quem agiu, o responsável, o solicitante), na ordem de preferência.
export async function notifyTicketChange(ticketId: number, readers: readonly (string | null | undefined)[]): Promise<void> {
  if (!Number.isInteger(ticketId) || ticketId <= 0) return;
  // Sem push ligado, o retrato do chamado ainda é acompanhado quando o Planner está ativo: os avisos dele são do site.
  const pushOn = isWebPushEnabled() && (await isNotificationsEnabled());
  if (!pushOn && !(await loadPlannerBarrel())?.onTicketStateChange) return;
  const valid = [...new Set(readers.map((reader) => reader?.trim().toLowerCase()).filter((reader): reader is string => Boolean(reader)))];
  if (valid.length === 0) return;
  const previous = locks.get(ticketId) ?? Promise.resolve();
  const run = previous
    .catch(() => undefined)
    .then(() => processChange(ticketId, valid, pushOn))
    .catch(() => console.warn(`[colabora] aviso push do chamado ${ticketId} falhou`));
  locks.set(ticketId, run);
  try {
    await run;
  } finally {
    if (locks.get(ticketId) === run) locks.delete(ticketId);
  }
}

// Webhook: o corpo padrão do Zammad traz responsável e solicitante; lê o chamado em nome deles.
export async function notifyFromWebhook(ticketId: number, payload: unknown): Promise<void> {
  const ticket = payload && typeof payload === "object" ? ((payload as { ticket?: { owner_id?: unknown; customer_id?: unknown } }).ticket ?? {}) : {};
  const ownerId = typeof ticket.owner_id === "number" ? ticket.owner_id : null;
  const customerId = typeof ticket.customer_id === "number" ? ticket.customer_id : null;
  const [ownerEmail, customerEmail] = await Promise.all([zammadEmail(ownerId), zammadEmail(customerId)]);
  await notifyTicketChange(ticketId, [ownerEmail, customerEmail]);
}

// Escrita feita pelo portal (POST/PUT do zammad-client). Acha o chamado pelo caminho/corpo/resposta e avisa depois de
// uma pequena espera (os gatilhos do Zammad mudam o estado logo depois do artigo de decisão).

export function scheduleFromWrite(info: ZammadWriteInfo): void {
  const ticketId = ticketIdOfWrite(info);
  if (!ticketId) return;
  // O gate (push configurado + admin ligado) fica em notifyTicketChange, que é assíncrono.
  setTimeout(() => {
    void notifyTicketChange(ticketId, [info.onBehalfOf]);
  }, AFTER_WRITE_DELAY_MS);
}
