import "server-only";
import type { OperationResult } from "@venore/plugin-sdk";
import type { ZammadTicketPriority, ZammadTicketState } from "../contracts/zammad";
import { loadSchema } from "./schema";
import { sharedSwrCache } from "./snapshot-cache";
import type { TicketNames } from "./ticket-names";
import { zammadRequest } from "./zammad-client";

// Estados e prioridades do Zammad (com o token da integração). Mudam raramente: frescos por 10 min e, até 1 h,
// entregues na hora enquanto atualizam em segundo plano; a leitura é única mesmo com várias telas pedindo juntas
// (shared/snapshot-cache.ts). "Recarregar do Zammad" (admin) zera estes também.
const FRESH_MS = 10 * 60 * 1000;
const STALE_MS = 60 * 60 * 1000;

const statesCache = sharedSwrCache<ZammadTicketState[]>("catalog.states", { freshMs: FRESH_MS, staleMs: STALE_MS, isCacheable: Array.isArray });
const prioritiesCache = sharedSwrCache<ZammadTicketPriority[]>("catalog.priorities", { freshMs: FRESH_MS, staleMs: STALE_MS, isCacheable: Array.isArray });

export function loadStates(): Promise<OperationResult<ZammadTicketState[]>> {
  return statesCache.get("all", () => zammadRequest<ZammadTicketState[]>("ticket_states"));
}

export function loadPriorities(): Promise<OperationResult<ZammadTicketPriority[]>> {
  return prioritiesCache.get("all", () => zammadRequest<ZammadTicketPriority[]>("ticket_priorities"));
}

// Os três catálogos que dão nome aos ids de um chamado (shared/ticket-names.ts). Falha em qualquer um = sem nomes: a
// busca volta a pedir `expand` ao Zammad.
export async function loadTicketNames(): Promise<TicketNames | null> {
  const [states, priorities, schema] = await Promise.all([loadStates(), loadPriorities(), loadSchema()]);
  if (!states.success || !priorities.success || !schema.success) return null;
  if (!Array.isArray(states.data) || !Array.isArray(priorities.data) || !Array.isArray(schema.data.groups)) return null;
  return {
    states: new Map(states.data.map((state) => [state.id, state.name])),
    priorities: new Map(priorities.data.map((priority) => [priority.id, priority.name])),
    groups: new Map(schema.data.groups.map((group) => [group.id, group.name])),
  };
}
