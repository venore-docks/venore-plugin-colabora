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
import { loadSchema, findZammadUserByEmail } from "../../shared/schema";
import { staffRoleFor } from "../../shared/directory";
import { loadTicketBudgets } from "../../shared/ticket-budgets";
import { describeState, isOpenTicket } from "../../shared/ticket-state";
import type { TvCard } from "../../shared/tv-board";
import type { TvScreenRow } from "../../shared/tv-store";
import type { TvBoardData, TvTicketSummary } from "./types";

// O plugin lê o Zammad em nome do DONO da tela (o Zammad só devolve o que a pessoa enxerga). Se ele perdeu o papel de
// gestor/admin, a TV para de mostrar chamados (falha segura) em vez de seguir com um acesso que ele não tem mais.
async function requesterForScreen(screen: TvScreenRow): Promise<OperationResult<Requester>> {
  const found = await findZammadUserByEmail(screen.ownerEmail);
  if (!found.success) return found;
  if (!found.data || !found.data.active) return failure("tv_owner_inactive", "A conta que criou esta tela não está ativa no Zammad. Crie a tela de novo, com outra conta.");
  const requester: Requester = { actorId: screen.ownerActorId, email: screen.ownerEmail, name: null, avatarMediaId: null, image: null, zammadUser: found.data, viewAs: null };
  const role = await staffRoleFor(requester);
  if (role !== "manager" && role !== "admin") return failure("tv_owner_not_manager", "Quem criou esta tela não é mais gestor. Crie a tela de novo, com uma conta de gestor.");
  return { success: true, data: requester };
}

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
  const requester = await requesterForScreen(screen);
  if (!requester.success) return requester;

  const [raw, strict, calendar, estimates] = await Promise.all([loadManagerSnapshot(requester.data), hasFlow(), loadBusinessCalendar(), loadEstimateOptions()]);
  if (!raw.success) return raw;

  const scope = statsScope(raw.data);
  const groups = new Set(screen.groupIds);
  const byId = new Map<number, ZammadExpandedTicket>();
  for (const ticket of [...raw.data.unassigned, ...raw.data.perMember.flat()]) {
    if (isOpenTicket(ticket) && scope.isCountable(ticket) && groups.has(ticket.group_id)) byId.set(ticket.id, ticket);
  }
  const tickets = [...byId.values()];
  const ownerNames = new Map(raw.data.members.map((member) => [member.id, member.name]));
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
  const requester = await requesterForScreen(screen);
  if (!requester.success) return requester;
  const viewed = await loadTicketForViewer(requester.data, ticketId, true);
  if (!viewed.success || !screen.groupIds.includes(viewed.data.ticket.group_id)) return failure("ticket_not_found", "Chamado não encontrado.");
  const { ticket } = viewed.data;

  const [articles, calendar, estimates, strict] = await Promise.all([loadArticles(requester.data, ticketId, { includeInternal: false }), loadBusinessCalendar(), loadEstimateOptions(), hasFlow()]);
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
