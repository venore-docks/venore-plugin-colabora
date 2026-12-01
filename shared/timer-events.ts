import type { TicketEventInput } from "./ticket-store";
import { historyItems, type RawHistory, type RawHistoryItem } from "./ticket-history";
import { normalizeName } from "./flow";

// Do histórico do Zammad (`GET /ticket_history/:id`) para os EVENTOS que o banco do Colabora guarda (v1.16.0).
// Puro: testado em timer-events.test.ts.
//
// Cada mudança de estado, setor ou responsável vira um evento com o retrato do chamado logo DEPOIS dela (estado, setor,
// responsável). O id do evento é o do item do histórico ("history:<id>"): ler o mesmo histórico de novo não duplica.
// O retrato inicial (na abertura) sai do "de" da primeira mudança de cada campo; campo que nunca mudou vale o atual.
// O histórico traz NOMES; os ids vêm de `id_from`/`id_to` quando o Zammad os manda, senão dos mapas abaixo.

export type TimerTicketRef = {
  ticketId: number;
  createdAt: string;
  stateId: number;
  stateName: string;
  groupId: number;
  ownerId: number | null;
  // Nome normalizado (sem acento/caixa) → id.
  stateIdByName: ReadonlyMap<string, number>;
  // Nome completo do grupo ("Pai::Filho") → id.
  groupIdByName: ReadonlyMap<string, number>;
  // Nome normalizado da pessoa → id (para o responsável, quando o histórico não traz o id).
  ownerIdByName: ReadonlyMap<string, number>;
};

type Snapshot = { stateId: number | null; stateName: string | null; groupId: number | null; ownerId: number | null };

const SYSTEM_OWNER_ID = 1;
const EMPTY_OWNER = /^[-\s]*$/;

function time(item: RawHistoryItem): number {
  return Date.parse(item.created_at ?? "");
}

// Sem responsável é o usuário 1 do Zammad (a fila): fica gravado como 1, porque `null` no banco significa "o evento não
// informa" (herda o anterior). Nome que não se resolve a um id também vira null.
function ownerOf(name: string | null | undefined, id: number | null | undefined, ref: TimerTicketRef): number | null {
  if (id) return id;
  const text = (name ?? "").trim();
  if (!text || EMPTY_OWNER.test(text)) return SYSTEM_OWNER_ID;
  return ref.ownerIdByName.get(normalizeName(text)) ?? null;
}

function groupOf(name: string | null | undefined, id: number | null | undefined, ref: TimerTicketRef): number | null {
  if (id) return id;
  return ref.groupIdByName.get((name ?? "").trim()) ?? null;
}

function stateOf(name: string | null | undefined, id: number | null | undefined, ref: TimerTicketRef): { id: number | null; name: string | null } {
  const text = (name ?? "").trim();
  return { id: id ?? ref.stateIdByName.get(normalizeName(text)) ?? null, name: text || null };
}

export function historyToEvents(raw: RawHistory, ref: TimerTicketRef): TicketEventInput[] {
  const changes = historyItems(raw)
    .filter((item) => item.history_object === "Ticket" && item.history_type === "updated" && ["state", "group", "owner"].includes(item.history_attribute ?? "") && !Number.isNaN(time(item)))
    .sort((a, b) => time(a) - time(b) || (a.id ?? 0) - (b.id ?? 0));

  // Retrato na abertura: o "de" da primeira mudança de cada campo; sem mudança, o valor atual do chamado.
  const first = (attribute: string) => changes.find((item) => item.history_attribute === attribute);
  const firstState = first("state");
  const firstGroup = first("group");
  const firstOwner = first("owner");
  const initialState = firstState ? stateOf(firstState.value_from, firstState.id_from, ref) : { id: ref.stateId, name: ref.stateName };
  const snapshot: Snapshot = {
    stateId: initialState.id,
    stateName: initialState.name,
    groupId: firstGroup ? groupOf(firstGroup.value_from, firstGroup.id_from, ref) : ref.groupId,
    ownerId: firstOwner ? ownerOf(firstOwner.value_from, firstOwner.id_from, ref) : ref.ownerId,
  };

  const created = Date.parse(ref.createdAt);
  const events: TicketEventInput[] = [];
  const emit = (eventId: string, at: number) =>
    events.push({ eventId, ticketId: ref.ticketId, occurredAt: new Date(at), stateId: snapshot.stateId, stateName: snapshot.stateName, groupId: snapshot.groupId, ownerId: snapshot.ownerId, source: "history" });
  if (!Number.isNaN(created)) emit(`history:created:${ref.ticketId}`, created);

  for (const item of changes) {
    const attribute = item.history_attribute;
    if (attribute === "state") {
      const next = stateOf(item.value_to, item.id_to, ref);
      snapshot.stateId = next.id;
      snapshot.stateName = next.name;
    } else if (attribute === "group") {
      snapshot.groupId = groupOf(item.value_to, item.id_to, ref) ?? snapshot.groupId;
    } else {
      snapshot.ownerId = ownerOf(item.value_to, item.id_to, ref);
    }
    emit(item.id ? `history:${item.id}` : `history:${ref.ticketId}:${item.created_at}:${attribute}`, time(item));
  }
  return events;
}
