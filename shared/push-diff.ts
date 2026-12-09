import { flowStepOf, normalizeName } from "./flow";

// Avisos push do Colabora (v1.20.0). Puro: testado em push-diff.test.ts.
//
// Compara o último retrato do chamado que já gerou avisos (`previous`, do banco) com o chamado agora e os artigos novos,
// e devolve QUEM (id no Zammad) recebe O QUÊ. Ninguém é avisado do que ele mesmo fez. Regras:
//   - solicitante: mudança de estado ou de responsável feita por outra pessoa; resposta pública da equipe (não nota interna);
//   - responsável: chamado atribuído a ele por outra pessoa; mudança de estado de outra pessoa; o solicitante respondeu;
//     nota interna de outra pessoa;
//   - gestores do setor (`managerIds`): chamado que entra na fila deles (estado Novo ou Reavaliação), inclusive o que
//     chega de outro setor já em Novo (transferência, v1.36.0: o retrato guarda o setor).
// Sem retrato anterior (primeira vez que o chamado passa por aqui) não há aviso, só o retrato é gravado; exceto chamado
// recém-aberto (`createdRecently`): aí o retrato de partida é "aberto, sem responsável, só o 1º artigo".

export const SYSTEM_USER_ID = 1;

// `groupId`: setor do último retrato (retratos anteriores à v1.36.0 não têm; aí a troca de setor não é detectada).
export type PushSnapshot = { stateName: string | null; ownerId: number | null; lastArticleId: number; groupId?: number | null };

export type PushTicket = {
  id: number;
  number: string;
  title: string;
  stateName: string;
  ownerId: number | null;
  customerId: number;
  groupId?: number | null;
  updatedById: number | null;
};

export type PushArticle = { id: number; internal: boolean; createdById: number; text: string };

export type PushKind = "state" | "owner_state" | "assigned" | "unassigned" | "owner_changed" | "queue" | "reply" | "customer_reply" | "internal_note";

export type PushMessage = { recipientId: number; kind: PushKind; title: string; body: string; tag: string };

const BODY_MAX = 140;

function snippet(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > BODY_MAX ? `${line.slice(0, BODY_MAX - 1)}…` : line;
}

function stateTitle(ticket: PushTicket): string {
  const step = flowStepOf(ticket.stateName);
  if (step === "concluido") return `Chamado #${ticket.number} concluído: confirme se ficou resolvido`;
  if (step === "nao_autorizado") return `Chamado #${ticket.number} não autorizado`;
  if (step === "aguardando_solicitante") return `Chamado #${ticket.number} aguarda a sua resposta`;
  return `Chamado #${ticket.number}: ${ticket.stateName}`;
}

function realOwner(id: number | null): number | null {
  return id && id !== SYSTEM_USER_ID ? id : null;
}

// Retrato de partida quando o banco ainda não tem o chamado.
export function startingSnapshot(createdRecently: boolean, articles: readonly PushArticle[]): PushSnapshot | null {
  if (!createdRecently) return null;
  const first = articles.length > 0 ? Math.min(...articles.map((article) => article.id)) : 0;
  return { stateName: null, ownerId: SYSTEM_USER_ID, lastArticleId: first };
}

export function snapshotOf(ticket: PushTicket, articles: readonly PushArticle[], previous: PushSnapshot | null): PushSnapshot {
  const maxArticle = articles.reduce((max, article) => Math.max(max, article.id), previous?.lastArticleId ?? 0);
  return { stateName: ticket.stateName, ownerId: ticket.ownerId, lastArticleId: maxArticle, groupId: ticket.groupId ?? previous?.groupId ?? null };
}

export function diffForPush(previous: PushSnapshot | null, ticket: PushTicket, articles: readonly PushArticle[], managerIds: readonly number[] = []): PushMessage[] {
  if (!previous) return [];
  const messages: PushMessage[] = [];
  const owner = realOwner(ticket.ownerId);
  const tag = `colabora-${ticket.id}`;

  const stateChanged = previous.stateName === null || normalizeName(previous.stateName) !== normalizeName(ticket.stateName);
  const stateChangedFromKnown = previous.stateName !== null && stateChanged;
  if (stateChangedFromKnown && ticket.updatedById !== ticket.customerId) {
    messages.push({ recipientId: ticket.customerId, kind: "state", title: stateTitle(ticket), body: ticket.title, tag });
  }
  if (stateChangedFromKnown && owner && ticket.updatedById !== owner && owner !== ticket.customerId) {
    messages.push({ recipientId: owner, kind: "owner_state", title: `Chamado #${ticket.number}: ${ticket.stateName}`, body: ticket.title, tag });
  }

  const ownerChanged = owner !== null && owner !== realOwner(previous.ownerId);
  if (owner && ownerChanged && ticket.updatedById !== owner) {
    messages.push({ recipientId: owner, kind: "assigned", title: `Chamado #${ticket.number} atribuído a você`, body: ticket.title, tag });
  }
  // Quem perdeu o chamado (passou a outra pessoa ou ficou sem responsável) é avisado, se não foi ele quem mexeu.
  const formerOwner = realOwner(previous.ownerId);
  if (formerOwner && formerOwner !== owner && formerOwner !== ticket.updatedById && formerOwner !== ticket.customerId) {
    messages.push({ recipientId: formerOwner, kind: "unassigned", title: `Chamado #${ticket.number} saiu das suas mãos`, body: ticket.title, tag });
  }
  // O solicitante sabe quando o chamado ganha (ou troca de) responsável, se não foi ele quem mexeu.
  if (ownerChanged && previous.stateName !== null && ticket.updatedById !== ticket.customerId && owner !== ticket.customerId) {
    messages.push({ recipientId: ticket.customerId, kind: "owner_changed", title: `Chamado #${ticket.number} tem um novo responsável`, body: ticket.title, tag });
  }

  // Entrada na fila do gestor: estado passou a Novo/Reavaliação (ou o chamado acabou de ser aberto), ou o chamado
  // chegou de outro setor (transferência). `managerIds` são os do setor ATUAL.
  const step = flowStepOf(ticket.stateName);
  const previousGroup = previous.groupId ?? null;
  const sectorChanged = previousGroup !== null && typeof ticket.groupId === "number" && previousGroup !== ticket.groupId;
  if ((stateChanged || sectorChanged) && (step === "novo" || step === "reavaliacao")) {
    const title = sectorChanged
      ? `Chamado #${ticket.number} transferido para o seu setor`
      : step === "novo"
        ? `Novo chamado #${ticket.number} na fila`
        : `Chamado #${ticket.number} reenviado para reavaliação`;
    for (const managerId of managerIds) {
      if (managerId === ticket.updatedById) continue;
      messages.push({ recipientId: managerId, kind: "queue", title, body: ticket.title, tag });
    }
  }

  const fresh = articles.filter((article) => article.id > previous.lastArticleId).sort((a, b) => a.id - b.id);
  for (const article of fresh) {
    const detail = snippet(article.text);
    const body = detail ? `${ticket.title}\n${detail}` : ticket.title;
    if (article.createdById === ticket.customerId) {
      if (owner && owner !== article.createdById) {
        messages.push({ recipientId: owner, kind: "customer_reply", title: `O solicitante respondeu no chamado #${ticket.number}`, body, tag });
      }
    } else if (article.internal) {
      if (owner && owner !== article.createdById) {
        messages.push({ recipientId: owner, kind: "internal_note", title: `Nota interna no chamado #${ticket.number}`, body, tag });
      }
    } else {
      messages.push({ recipientId: ticket.customerId, kind: "reply", title: `Nova resposta no chamado #${ticket.number}`, body, tag });
    }
  }

  // Um aviso por pessoa e tipo (várias respostas seguidas viram uma; o texto é o da última).
  const unique = new Map<string, PushMessage>();
  for (const message of messages) unique.set(`${message.recipientId}:${message.kind}`, message);
  return [...unique.values()];
}

// Chamado de uma escrita feita pelo portal: `PUT tickets/:id`, `POST ticket_articles` (ticket_id no corpo) ou
// `POST tickets` (id na resposta). Outras escritas não geram aviso.
export type ZammadWriteInfo = { method: string; path: string; body: unknown; data: unknown; onBehalfOf: string | undefined };

export function ticketIdOfWrite(info: Pick<ZammadWriteInfo, "path" | "body" | "data">): number | null {
  const path = info.path.replace(/^\/+/, "").split("?")[0];
  const fromPath = /^tickets\/(\d+)$/.exec(path);
  if (fromPath) return Number(fromPath[1]);
  const pick = (value: unknown, key: string) => (value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined);
  if (path === "ticket_articles") {
    const id = pick(info.body, "ticket_id") ?? pick(info.data, "ticket_id");
    return typeof id === "number" ? id : typeof id === "string" && /^\d+$/.test(id) ? Number(id) : null;
  }
  if (path === "tickets") {
    const id = pick(info.data, "id");
    return typeof id === "number" ? id : null;
  }
  return null;
}
