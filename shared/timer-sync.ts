import "server-only";
import type { ZammadExpandedTicket } from "../contracts/zammad";
import { loadBusinessCalendar } from "./calendar";
import { teamFor } from "./directory";
import { normalizeName } from "./flow";
import { deriveIntervals } from "./intervals";
import { loadAgentOptions } from "./own-ticket";
import type { Requester } from "./requester";
import { loadSchema } from "./schema";
import type { RawHistory } from "./ticket-history";
import { ticketsToSync } from "./history-coverage";
import { listOpenIntervals, listTicketEvents, listTicketIntervals, replaceTicketIntervals, saveTicketEvents } from "./ticket-store";
import { historyToEvents } from "./timer-events";
import { zammadRequest } from "./zammad-client";

// REGISTRO dos cronômetros (v1.16.0). A fonte é o histórico do Zammad: cada mudança de estado, setor ou responsável vira
// um evento no banco do Colabora (idempotente) e os intervalos (tempo em cada estado, corrido e útil) são recalculados
// por inteiro. Quem chama: a tela do chamado (a cada leitura da equipe) e "Atualizar registros" do painel do setor.
// Recalcular só acontece quando entrou evento novo (ou o chamado ainda não tinha intervalos); ler de novo é barato.
// O banco indisponível NUNCA derruba a tela: quem chama usa try/catch.

export async function syncTicketTimers(requester: Requester, ticket: ZammadExpandedTicket, raw: RawHistory): Promise<{ events: number; recomputed: boolean }> {
  const [options, schema, team, calendar] = await Promise.all([loadAgentOptions(), loadSchema(), teamFor(requester), loadBusinessCalendar()]);

  const stateIdByName = new Map<string, number>();
  if (options.success) {
    for (const state of options.data.states) {
      stateIdByName.set(normalizeName(state.name), state.id);
      stateIdByName.set(normalizeName(state.label), state.id);
    }
  }
  const groupIdByName = new Map<string, number>();
  if (schema.success) for (const group of schema.data.groups) groupIdByName.set(group.name, group.id);
  // Responsável pelo NOME (o histórico traz nomes): a equipe do gestor e os usuários que o próprio histórico cita.
  const ownerIdByName = new Map<string, number>();
  for (const member of team.members) ownerIdByName.set(normalizeName(member.name), member.id);
  for (const [id, user] of Object.entries(raw.assets?.User ?? {})) {
    const name = [user?.firstname, user?.lastname].filter((part) => part && part.trim()).join(" ");
    if (name) ownerIdByName.set(normalizeName(name), Number(id));
  }

  const events = historyToEvents(raw, {
    ticketId: ticket.id,
    createdAt: ticket.created_at,
    stateId: ticket.state_id,
    stateName: ticket.state,
    groupId: ticket.group_id,
    ownerId: ticket.owner_id,
    stateIdByName,
    groupIdByName,
    ownerIdByName,
  });
  const inserted = await saveTicketEvents(events);
  const registered = await listTicketIntervals([ticket.id]);
  if (inserted === 0 && registered.length > 0) return { events: 0, recomputed: false };

  const stored = await listTicketEvents(ticket.id);
  await replaceTicketIntervals(
    ticket.id,
    deriveIntervals(
      ticket.id,
      stored.map((event) => ({
        eventId: event.eventId,
        occurredAt: event.occurredAt,
        stateId: event.stateId,
        stateName: event.stateName,
        groupId: event.groupId,
        ownerId: event.ownerId,
        motivoPausa: event.motivoPausa,
      })),
      calendar,
    ),
  );
  return { events: inserted, recomputed: true };
}

// Dos candidatos (shared/history-coverage.ts), os que ainda não têm registro ou cujo registro ficou para trás.
// Falha do banco sobe como exceção: quem chama decide (a tela mostra "indisponível", nunca cai).
export async function pendingHistory<T extends ZammadExpandedTicket>(candidates: readonly T[]): Promise<T[]> {
  const registered = await listOpenIntervals(candidates.map((ticket) => ticket.id));
  return ticketsToSync(candidates, registered);
}

const BATCH = 4;

// Registra até `max` chamados, de 4 em 4 (o Zammad leva ~0,3–0,8 s por histórico). Idempotente.
export async function syncTicketsHistory(requester: Requester, tickets: readonly ZammadExpandedTicket[], max: number): Promise<{ synced: number; failed: number }> {
  const run = tickets.slice(0, max);
  let synced = 0;
  let failed = 0;
  for (let index = 0; index < run.length; index += BATCH) {
    const results = await Promise.all(
      run.slice(index, index + BATCH).map(async (ticket) => {
        try {
          return await syncTicketTimersById(requester, ticket);
        } catch {
          return false;
        }
      }),
    );
    for (const ok of results) {
      if (ok) synced += 1;
      else failed += 1;
    }
  }
  return { synced, failed };
}

// Registro automático depois que o Início do gestor responde (v1.18.0): poucos por vez e um só por gestor ao mesmo
// tempo, para não somar leituras ao Zammad a cada atualização da página. O que sobrar vai na próxima visita (ou no
// botão "Atualizar registros").
const AUTO_MAX = 12;
const running = ((globalThis as typeof globalThis & { __colaboraHistorySync?: Set<number> }).__colaboraHistorySync ??= new Set<number>());

export async function autoSyncHistory(requester: Requester, tickets: readonly ZammadExpandedTicket[]): Promise<void> {
  const key = requester.zammadUser.id;
  if (running.has(key) || tickets.length === 0) return;
  running.add(key);
  try {
    await syncTicketsHistory(requester, tickets, AUTO_MAX);
  } catch {
    console.warn("[colabora] registro automatico do historico falhou");
  } finally {
    running.delete(key);
  }
}

// Lê o histórico do chamado no Zammad (em nome da pessoa) e registra. Falha de leitura = erro para quem chamou decidir.
export async function syncTicketTimersById(requester: Requester, ticket: ZammadExpandedTicket): Promise<boolean> {
  const history = await zammadRequest<RawHistory>(`ticket_history/${ticket.id}`, { onBehalfOf: requester.email });
  if (!history.success) return false;
  await syncTicketTimers(requester, ticket, history.data);
  return true;
}

