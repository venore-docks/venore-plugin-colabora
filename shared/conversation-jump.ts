// Tela do chamado (v1.48.0): o PEDIDO (1ª mensagem) sai da conversa e ganha seção própria, e um atalho no topo leva à
// conversa. Puro: usado no servidor (ticket-view.tsx) e testado em conversation-jump.test.ts.
import type { MessageRole } from "../contracts/types";
import { elapsedSince } from "./format";
import { makeExcerpt } from "./html-text";

type JumpMessage = { role: MessageRole; internal: boolean; authorName: string; text: string; createdAt: string };

/** O pedido é a 1ª mensagem, desde que não seja nota interna (aí não há pedido à parte: tudo fica na conversa). */
export function splitOpening<T extends { internal: boolean }>(messages: readonly T[]): { opening: T | null; rest: T[] } {
  const [first, ...rest] = messages;
  if (!first || first.internal) return { opening: null, rest: [...messages] };
  return { opening: first, rest };
}

export type ConversationJump = {
  // "2 mensagens", "1 mensagem", "Ainda sem mensagens".
  countLabel: string;
  // "última de Maria Souza, há 3 h" (null sem mensagens).
  lastLabel: string | null;
  // Resposta que pede a vez de quem está vendo ("Maria Souza respondeu há 5 min" + trecho). null = atalho comum.
  fresh: { title: string; excerpt: string } | null;
};

export function countLabel(count: number): string {
  if (count === 0) return "Ainda sem mensagens";
  return count === 1 ? "1 mensagem" : `${count} mensagens`;
}

const authorOf = (message: JumpMessage) => (message.role === "me" ? "você" : message.authorName);

/**
 * O atalho para a conversa. `freshFrom` diz de quem é a resposta nova que a pessoa precisa ver: o solicitante (visão da
 * equipe, `customerWaiting`) ou a equipe (visão do solicitante, `awaitingYou`). A última mensagem desse lado vira o
 * aviso; sem nenhuma, fica o atalho comum.
 */
export function conversationJump(rest: readonly JumpMessage[], freshFrom: "customer" | "team" | null, now: Date = new Date()): ConversationJump {
  const last = rest.at(-1) ?? null;
  const fresh = freshFrom ? [...rest].reverse().find((message) => message.role === freshFrom && !message.internal) : undefined;
  return {
    countLabel: countLabel(rest.length),
    lastLabel: last ? `última de ${authorOf(last)}, ${elapsedSince(last.createdAt, now)}` : null,
    fresh: fresh
      ? {
          title: freshFrom === "team" ? `A equipe respondeu ${elapsedSince(fresh.createdAt, now)}` : `${fresh.authorName} respondeu ${elapsedSince(fresh.createdAt, now)}`,
          excerpt: makeExcerpt(fresh.text, 140) || "(anexo)",
        }
      : null,
  };
}
