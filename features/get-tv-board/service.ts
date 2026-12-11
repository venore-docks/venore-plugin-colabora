import type { OperationResult } from "@venore/plugin-sdk";
import type { ZammadExpandedTicket } from "../../contracts/zammad";
import { isUnassigned } from "../../shared/access-rules";
import { loadBusinessCalendar } from "../../shared/calendar";
import { serializeCalendar } from "../../shared/business-hours";
import { DEADLINE_FIELD } from "../../shared/deadline";
import { estimateOptions, type EstimateOption } from "../../shared/estimate";
import { flowStepOf } from "../../shared/flow";
import { formatGroupName } from "../../shared/format";
import { htmlToText } from "../../shared/html-text";
import { loadManagerSnapshot, statsScope } from "../../shared/manager-snapshot";
import { loadAgentOptions, loadArticles, loadTicketForViewer } from "../../shared/own-ticket";
import { getPeople } from "../../shared/people";
import { bucketOf } from "../../shared/queue-buckets";
import type { Requester } from "../../shared/requester";
import { articleAuthorId } from "../../shared/requester-choice";
import { failure } from "../../shared/results";
import { loadSchema } from "../../shared/schema";
import { readersForGroups } from "../../shared/tv-reading";
import { loadTicketBudgets } from "../../shared/ticket-budgets";
import { describeState, isOpenTicket } from "../../shared/ticket-state";
import type { TvCard } from "../../shared/tv-board";
import type { TvScreenRow } from "../../shared/tv-store";
import type { TvBoardData, TvTicketSummary } from "./types";

async function loadEstimateOptions(): Promise<EstimateOption[]> {
  const schema = await loadSchema();
  return (schema.success ? estimateOptions(schema.data.attributes) : null) ?? [];
}

// O Zammad do plugin tem o fluxo da FEM? (estado desconhecido não é agrupado em silêncio em Novo/Em andamento).
async function hasFlow(): Promise<boolean> {
  const options = await loadAgentOptions();
  return options.success && options.data.states.some((state) => flowStepOf(state.name) !== null);
}

function deadlineOf(ticket: ZammadExpandedTicket): string | null {
  const value = (ticket as unknown as Record<string, unknown>)[DEADLINE_FIELD];
  if (typeof value !== "string" || !value) return null;
  const instant = new Date(value);
  return Number.isNaN(instant.getTime()) ? null : instant.toISOString();
}

// O quadro: da leitura da equipe (a mesma, em cache, da Fila e do Início do gestor: não custa nada a mais no Zammad por TV).
// Só os chamados abertos dos setores da tela, fora os de teste e os resolvidos na abertura (mesmo recorte das estatísticas).
// Nada de leitura por chamado: sem solicitante nem tags no cartão.
export async function getTvBoard(screen: TvScreenRow, brand: TvBoardData["brand"]): Promise<OperationResult<TvBoardData>> {
  const { requesters } = await readersForGroups(screen.groupIds);
  if (requesters.length === 0) return failure("tv_no_reader", "Nenhum gestor ativo no Zammad atende os setores desta tela.");
  const [snapshots, strict, calendar, estimates] = await Promise.all([
    Promise.all(requesters.map((entry) => loadManagerSnapshot(entry.requester))),
    hasFlow(),
    loadBusinessCalendar(),
    loadEstimateOptions(),
  ]);
  const groups = new Set(screen.groupIds);
  const byId = new Map<number, ZammadExpandedTicket>();
  const ownerNames = new Map<number, string>();
  let read = 0;
  for (const snapshot of snapshots) {
    if (!snapshot.success) continue;
    read += 1;
    const scope = statsScope(snapshot.data);
    for (const member of snapshot.data.members) ownerNames.set(member.id, member.name);
    for (const ticket of [...snapshot.data.unassigned, ...snapshot.data.perMember.flat()]) {
      if (isOpenTicket(ticket) && scope.isCountable(ticket) && groups.has(ticket.group_id)) byId.set(ticket.id, ticket);
    }
  }
  // Nenhuma leitura deu certo: erro (a TV mantém o último quadro e avisa), não um quadro vazio que pareceria "tudo em dia".
  if (read === 0) return failure("tv_read_failed", "Não foi possível ler os chamados no Zammad agora.");
  const tickets = [...byId.values()];
  const now = new Date();
  const budgets = await loadTicketBudgets(tickets, { calendar, estimates, now });

  const cards: TvCard[] = tickets.flatMap((ticket) => {
    const state = describeState(ticket.state ?? "");
    const ownerId = isUnassigned(ticket.owner_id) ? null : ticket.owner_id;
    const stage = bucketOf(state.step, ownerId !== null, state.closed, strict);
    if (!stage || stage === "finalizado") return [];
    const budget = budgets.get(ticket.id) ?? null;
    return [
      {
        id: ticket.id,
        number: String(ticket.number),
        title: ticket.title,
        stage,
        stateLabel: state.label,
        color: state.color,
        ownerName: ownerId === null ? null : (ownerNames.get(ownerId) ?? null),
        createdAt: ticket.created_at,
        since: budget?.stepSince ?? ticket.updated_at,
        budget,
      },
    ];
  });

  return { success: true, data: { screen: { id: screen.id, name: screen.name }, brand, cards, calendar: serializeCalendar(calendar), measuredAt: now.toISOString() } };
}

const REQUEST_MAX = 700;
const ACTIVITY_MAX = 160;
const ACTIVITY_COUNT = 3;

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

// Resumo de um chamado ao clicar no cartão. O chamado precisa ser de um setor desta tela (senão, "não encontrado": a TV
// não vira uma forma de ler chamado de outro setor pelo número). Só mensagens PÚBLICAS: a TV é vista por quem passa.
export async function getTvTicketSummary(screen: TvScreenRow, ticketId: number): Promise<OperationResult<TvTicketSummary>> {
  const { requesters } = await readersForGroups(screen.groupIds);
  let found: { requester: Requester; ticket: ZammadExpandedTicket } | null = null;
  for (const entry of requesters) {
    const viewed = await loadTicketForViewer(entry.requester, ticketId, true);
    if (viewed.success && screen.groupIds.includes(viewed.data.ticket.group_id)) {
      found = { requester: entry.requester, ticket: viewed.data.ticket };
      break;
    }
  }
  if (!found) return failure("ticket_not_found", "Chamado não encontrado.");
  const { ticket } = found;
  const reader = found.requester;

  const [articles, calendar, estimates, strict] = await Promise.all([loadArticles(reader, ticketId, { includeInternal: false }), loadBusinessCalendar(), loadEstimateOptions(), hasFlow()]);
  const publicArticles = articles.success ? articles.data.filter((article) => article.sender !== "System") : [];
  const people = await getPeople([ticket.customer_id, ...(isUnassigned(ticket.owner_id) ? [] : [ticket.owner_id as number]), ...publicArticles.map((article) => articleAuthorId(article))]);
  const budgets = await loadTicketBudgets([ticket], { calendar, estimates, now: new Date() });

  const state = describeState(ticket.state ?? "");
  const ownerId = isUnassigned(ticket.owner_id) ? null : ticket.owner_id;
  const stage = bucketOf(state.step, ownerId !== null, state.closed, strict) ?? "outros";
  const first = publicArticles[0];
  return {
    success: true,
    data: {
      id: ticket.id,
      number: String(ticket.number),
      title: ticket.title,
      stage,
      stateLabel: state.label,
      color: state.color,
      groupName: formatGroupName(ticket.group),
      requesterName: people.get(ticket.customer_id)?.name ?? null,
      ownerName: ownerId === null ? null : (people.get(ownerId)?.name ?? null),
      createdAt: ticket.created_at,
      deadline: deadlineOf(ticket),
      budget: budgets.get(ticket.id) ?? null,
      calendar: serializeCalendar(calendar),
      request: first ? clip(first.content_type === "text/html" ? htmlToText(first.body) : first.body, REQUEST_MAX) : "",
      activities: publicArticles
        .slice(-ACTIVITY_COUNT)
        .reverse()
        .map((article) => ({
          at: article.created_at,
          author: people.get(articleAuthorId(article))?.name ?? "Equipe",
          text: clip(article.content_type === "text/html" ? htmlToText(article.body) : article.body, ACTIVITY_MAX),
        })),
    },
  };
}
