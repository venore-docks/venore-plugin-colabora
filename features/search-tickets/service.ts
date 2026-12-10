import type { ZammadExpandedTicket } from "../../contracts/zammad";
import { isStaff, isSupervisor, viewerMode } from "../../shared/access-rules";
import { managedGroupsFor, staffRoleFor } from "../../shared/directory";
import { formatGroupName } from "../../shared/format";
import { getPeople } from "../../shared/people";
import type { Requester } from "../../shared/requester";
import { loadManagerSnapshot } from "../../shared/manager-snapshot";
import { searchTicketsByOwner } from "../../shared/ticket-search";
import { FIND_LIMIT, isSearchable, parseFindQuery, rankCandidates, type FindCandidate } from "../../shared/ticket-find";
import { describeState } from "../../shared/ticket-state";
import { zammadRequest } from "../../shared/zammad-client";
import type { SearchHit, SearchTicketsResult, TicketFilter } from "./types";

const OWN_LIMIT = 100;
const NUMBER_LIMIT = 30;

// Busca de chamados por número, título e pessoa. O Zammad faz a primeira peneira (em nome da pessoa, só volta o que os
// grupos dela permitem) e depois TODO resultado passa por `viewerMode`, a mesma regra que abre ou nega a tela do chamado:
// quem não pode abrir o chamado nem o vê na busca.
//   candidatos = os da própria pessoa + (equipe) os que estão com ela + (gestor) os do setor que enxerga
//                + (busca por número) o número em qualquer chamado que ela possa abrir, mesmo antigo.
export async function searchTickets(requester: Requester, input: { term: string; filter: TicketFilter }): Promise<SearchTicketsResult> {
  const query = parseFindQuery(input.term);
  if (!isSearchable(query)) return { success: true, data: { hits: [], recentOnly: false } };

  const meId = requester.zammadUser.id;
  const role = await staffRoleFor(requester);
  const staff = isStaff(role);
  const pools: Promise<ZammadExpandedTicket[] | null>[] = [
    // Os que a pessoa abriu (agente e gestor também são solicitantes dos próprios).
    zammadRequest<ZammadExpandedTicket[]>(`tickets/search?${new URLSearchParams({ query: `customer_id:${meId}`, limit: String(OWN_LIMIT), expand: "true", sort_by: "updated_at", order_by: "desc" })}`, {
      onBehalfOf: requester.email,
    }).then((r) => (r.success && Array.isArray(r.data) ? r.data : null)),
  ];
  if (staff) pools.push(searchTicketsByOwner(requester, meId).then((r) => (r.success ? r.data : null)));
  if (isSupervisor(role)) {
    pools.push(
      loadManagerSnapshot(requester, { includeClosed: true }).then((r) => (r.success ? [...r.data.unassigned, ...r.data.perMember.flat()] : null)),
    );
  }
  if (query.digits) {
    pools.push(
      zammadRequest<ZammadExpandedTicket[]>(`tickets/search?${new URLSearchParams({ query: `number:${query.digits}*`, limit: String(NUMBER_LIMIT), expand: "true" })}`, {
        onBehalfOf: requester.email,
      }).then((r) => (r.success && Array.isArray(r.data) ? r.data : null)),
    );
  }

  const results = await Promise.all(pools);
  // Nenhuma leitura respondeu: erro de verdade, não "nada encontrado".
  if (results.every((pool) => pool === null)) {
    return { success: false, error: { code: "colabora.search_failed", message: "Não foi possível buscar agora. Tente de novo em instantes." } };
  }
  const byId = new Map<number, ZammadExpandedTicket>();
  for (const pool of results) for (const ticket of pool ?? []) byId.set(ticket.id, ticket);

  const managed = isSupervisor(role) ? await managedGroupsFor(requester) : [];
  const openable = [...byId.values()].filter((ticket) =>
    viewerMode({
      customerId: ticket.customer_id,
      ownerId: ticket.owner_id,
      meId,
      role,
      asAgent: staff,
      managesGroup: managed.includes(ticket.group_id),
    }),
  );

  const filtered = openable.filter((ticket) => {
    const closed = describeState(ticket.state ?? "").closed;
    return input.filter === "all" || (input.filter === "closed" ? closed : !closed);
  });

  // Nomes só para a equipe (o solicitante nunca vê nem busca por nome de outra pessoa).
  const people = staff ? await getPeople(filtered.flatMap((ticket) => [ticket.customer_id, ticket.owner_id ?? 0])) : new Map();
  const rows = filtered.map((ticket) => {
    const requesterName = staff && ticket.customer_id !== meId ? (people.get(ticket.customer_id)?.name ?? null) : null;
    const candidate: FindCandidate & { ticket: ZammadExpandedTicket } = {
      number: String(ticket.number),
      title: ticket.title,
      group: formatGroupName(ticket.group),
      requesterName,
      ownerName: staff ? (people.get(ticket.owner_id ?? 0)?.name ?? null) : null,
      updatedAt: ticket.updated_at,
      ticket,
    };
    return candidate;
  });

  const hits: SearchHit[] = rankCandidates(rows, query, FIND_LIMIT).map(({ ticket, requesterName }) => {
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
      requesterName,
      updatedAt: ticket.updated_at,
    };
  });
  return { success: true, data: { hits, recentOnly: query.digits === null } };
}
