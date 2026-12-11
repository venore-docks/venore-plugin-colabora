import "server-only";
import type { Requester } from "./requester";
import { TagCache } from "./tag-cache";
import { zammadRequest } from "./zammad-client";

// Tags dos chamados. A busca do Zammad (`tickets/search`) não traz as tags, então lemos uma a uma
// (`GET /tags?object=Ticket&o_id=<id>`), em nome de quem pede, com poucas em paralelo e cache (shared/tag-cache.ts):
// a tag guardada vale enquanto o `updated_at` do chamado não mudar, por até 1 h (eram 60 s: a lista relia tudo a cada
// minuto, uma chamada de ~1 s por chamado).
// Falha numa leitura = sem tags naquele card (nunca derruba a lista).
// A fila só pede as tags das linhas da aba aberta; 12 por vez segura o tempo sem sobrecarregar o Zammad.
const CONCURRENCY = 12;
const TTL_MS = 60 * 60 * 1000;
const SHORT_TTL_MS = 60 * 1000;

// Em `globalThis` porque o Next pode carregar o módulo mais de uma vez no mesmo processo (telas, rotas e ações).
const holder = globalThis as typeof globalThis & { __colaboraTagCache?: TagCache; __colaboraTagReads?: Map<string, Promise<string[] | null>> };
const cache = (holder.__colaboraTagCache ??= new TagCache({ ttlMs: TTL_MS, shortTtlMs: SHORT_TTL_MS }));
// Leituras em andamento: duas telas pedindo a tag do mesmo chamado esperam a mesma chamada.
const reading = (holder.__colaboraTagReads ??= new Map<string, Promise<string[] | null>>());

// `null` = a leitura falhou (diferente de "sem tags").
async function readTags(requester: Requester, ticketId: number): Promise<string[] | null> {
  const result = await zammadRequest<{ tags?: unknown }>(`tags?object=Ticket&o_id=${ticketId}`, { onBehalfOf: requester.email, timeoutMs: 10000 });
  if (!result.success || !Array.isArray(result.data?.tags)) return null;
  return result.data.tags.filter((tag): tag is string => typeof tag === "string");
}

function readOnce(requester: Requester, ticket: { id: number; updated_at?: string | null }): Promise<string[] | null> {
  const key = `${ticket.id}:${ticket.updated_at ?? ""}`;
  const running = reading.get(key);
  if (running) return running;
  const promise = readTags(requester, ticket.id)
    .then((tags) => {
      cache.set(ticket, tags);
      return tags;
    })
    .finally(() => {
      if (reading.get(key) === promise) reading.delete(key);
    });
  reading.set(key, promise);
  return promise;
}

export async function loadTicketTags(requester: Requester, tickets: readonly { id: number; updated_at?: string | null }[]): Promise<Map<number, string[]>> {
  const out = new Map<number, string[]>();
  const pending: { id: number; updated_at?: string | null }[] = [];
  for (const ticket of tickets) {
    const hit = cache.get(ticket);
    if (hit) out.set(ticket.id, hit);
    else pending.push(ticket);
  }

  let next = 0;
  async function worker(): Promise<void> {
    while (next < pending.length) {
      const ticket = pending[next++];
      out.set(ticket.id, (await readOnce(requester, ticket)) ?? []);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pending.length) }, worker));
  return out;
}
