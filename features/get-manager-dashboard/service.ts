import type { OperationResult } from "@venore/plugin-sdk";
import { formatGroupName } from "../../shared/format";
import type { ZammadExpandedTicket } from "../../contracts/zammad";
import type { TimeBudget } from "../../contracts/types";
import { isUnassigned } from "../../shared/access-rules";
import { DEADLINE_FIELD } from "../../shared/deadline";
import { ESTIMATE_FIELD, estimateLabel, estimateOptions, type EstimateOption } from "../../shared/estimate";
import { loadSchema } from "../../shared/schema";
import { flowStepOf, type FlowStep } from "../../shared/flow";
import { loadAgentOptions } from "../../shared/own-ticket";
import { OPEN_STAGES, OPEN_TAB, bucketOf, countBuckets, type QueueBucket } from "../../shared/queue-buckets";
import { describeState } from "../../shared/ticket-state";
import { assigneesFor, teamFor } from "../../shared/directory";
import { loadManagerSnapshot, statsScope } from "../../shared/manager-snapshot";
import { countableRows } from "../../shared/test-tickets";
import { isUrgentPriority, pickLeastLoaded, sectorChips, sortQueue, summarizeManager, ageMs, type KpiTicket, type SectorChip } from "../../shared/manager-stats";
import { attentionItems, deadlineBucketOf, deadlineSummary, DEFAULT_PERIOD, flowSeries, leadTimeSeconds, stageBars, stageLoads, type AttentionReason } from "../../shared/manager-insights";
import { loadBusinessCalendar } from "../../shared/calendar";
import { businessDaySeconds, serializeCalendar } from "../../shared/business-hours";
import { loadTicketBudgets } from "../../shared/ticket-budgets";
import { coverageCandidates } from "../../shared/history-coverage";
import { buildSectorTree, normalizeSelection, selectedGroupIds } from "../../shared/sector-tree";
import { aggregateSectorTimers } from "../../shared/sector-timers";
import { listIntervalsByGroups, type TicketIntervalRow } from "../../shared/ticket-store";
import { pendingHistory } from "../../shared/timer-sync";
import { getPeople } from "../../shared/people";
import type { Requester } from "../../shared/requester";
import { priorityLabel } from "../../shared/ticket-options";
import { loadTicketTags } from "../../shared/ticket-tags";
import { isAwaitingDecision, isAwaitingRequester, isCustomerWaiting, isOpenTicket } from "../../shared/ticket-state";
import type {
  AllocationOptions,
  AssigneeOption,
  ManagerDashboardInput,
  NowMember,
  ManagerDashboardOutcomeResult,
  GetQueueBoardInput,
  GetQueueBoardResult,
  GetTeamLoadsResult,
  QueueRow,
  TeamLoads,
} from "./types";

// Rótulos do tempo previsto (opções do campo do Zammad; schema em cache). Sem o campo, lista vazia.
async function loadEstimateOptions(): Promise<EstimateOption[]> {
  const schema = await loadSchema();
  return (schema.success ? estimateOptions(schema.data.attributes) : null) ?? [];
}

// "Precisa de você": linhas na primeira tela.
const ATTENTION_TOP = 5;
// "Em aberto": linhas por etapa na primeira tela (o resto vem na aba da etapa).
const OVERVIEW_PER_STAGE = 10;
// Aba Finalizado: só os mais recentes (é consulta; o resto continua no histórico de cada pessoa).
const FINISHED_LIMIT = 50;

type Snapshot = {
  now: number;
  members: { id: number; name: string }[];
  // Sem responsável: abertos (a fila) e encerrados (Finalizado).
  queue: ZammadExpandedTicket[];
  unassignedClosed: ZammadExpandedTicket[];
  // Os de cada agente (mesma ordem de `members`): só abertos, ou também encerrados com `includeClosed`.
  perMember: ZammadExpandedTicket[][];
};

const isClosed = (ticket: ZammadExpandedTicket) => !isOpenTicket(ticket);

// A fila e os chamados de cada agente da equipe, vindos da leitura compartilhada (shared/manager-snapshot.ts: em
// memória, 1 + N buscas só quando o cache vence). `includeClosed`: os de cada agente vêm também encerrados — só para a
// aba Finalizado.
async function loadSnapshot(requester: Requester, options: { includeClosed?: boolean } = {}): Promise<OperationResult<Snapshot>> {
  const raw = await loadManagerSnapshot(requester, options);
  if (!raw.success) return raw;
  return {
    success: true,
    data: {
      now: Date.now(),
      members: raw.data.members,
      queue: raw.data.unassigned.filter((ticket) => !isClosed(ticket)),
      unassignedClosed: raw.data.unassigned.filter(isClosed),
      perMember: raw.data.perMember,
    },
  };
}

function toKpiTicket(ticket: ZammadExpandedTicket): KpiTicket {
  return { id: ticket.id, ownerId: ticket.owner_id, priority: ticket.priority ?? "", customerWaiting: isCustomerWaiting(ticket), createdAt: ticket.created_at };
}

function loadsOf(snapshot: Snapshot): Map<number, { open: number; waiting: number; awaitingRequester: number }> {
  const loads = new Map<number, { open: number; waiting: number; awaitingRequester: number }>();
  snapshot.members.forEach((member, index) => {
    // Carga = só os abertos (com includeClosed, a lista traz também os encerrados).
    const tickets = (snapshot.perMember[index] ?? []).filter((ticket) => !isClosed(ticket));
    loads.set(member.id, {
      open: tickets.length,
      waiting: tickets.filter((ticket) => isCustomerWaiting(ticket)).length,
      awaitingRequester: tickets.filter((ticket) => isAwaitingRequester(ticket)).length,
    });
  });
  return loads;
}

// Linha "crua": tudo que vem da busca, sem solicitante nem tags (esses custam uma leitura por chamado — ver
// completeRows). null = fora da fila (estado genérico encerrado).
function toRow(ticket: ZammadExpandedTicket, now: number, ownerNames: Map<number, string>, estimates: EstimateOption[] = [], strict = false): QueueRow | null {
  const state = describeState(ticket.state ?? "");
  const ownerId = isUnassigned(ticket.owner_id) ? null : ticket.owner_id;
  const bucket = bucketOf(state.step, ownerId !== null, state.closed, strict);
  if (!bucket) return null;
  const raw = ticket as unknown as Record<string, unknown>;
  const deadlineValue = raw[DEADLINE_FIELD];
  const deadlineInstant = typeof deadlineValue === "string" && deadlineValue ? new Date(deadlineValue) : null;
  return {
    deadline: deadlineInstant && !Number.isNaN(deadlineInstant.getTime()) ? deadlineInstant.toISOString() : null,
    estimateLabel: estimateLabel(estimates, raw[ESTIMATE_FIELD]),
    budget: null,
    id: ticket.id,
    number: String(ticket.number),
    title: ticket.title,
    group: formatGroupName(ticket.group),
    groupId: ticket.group_id,
    priorityId: ticket.priority_id,
    priorityLabel: priorityLabel(ticket.priority ?? ""),
    urgent: isUrgentPriority(ticket.priority),
    requesterName: null,
    ageMs: ageMs(ticket.created_at, now),
    step: state.step,
    stateLabel: state.label,
    stateColor: state.color,
    bucket,
    ownerId,
    ownerName: ownerId === null ? null : (ownerNames.get(ownerId) ?? null),
    tags: [],
  };
}

// Solicitante e tags SÓ das linhas que vão para a tela: a busca do Zammad não traz nenhum dos dois, e cada um é
// uma leitura por pessoa/chamado (com cache). `withTags: false` pula as tags (aba Finalizado: não ajudam a decidir).
async function completeRows(requester: Requester, rows: QueueRow[], tickets: Map<number, ZammadExpandedTicket>, withTags = true): Promise<QueueRow[]> {
  const source = rows.flatMap((row) => {
    const ticket = tickets.get(row.id);
    return ticket ? [ticket] : [];
  });
  const [people, tags] = await Promise.all([
    getPeople(source.map((ticket) => ticket.customer_id)),
    withTags ? loadTicketTags(requester, source) : Promise.resolve(new Map<number, string[]>()),
  ]);
  return rows.map((row) => {
    const customerId = tickets.get(row.id)?.customer_id;
    return {
      ...row,
      requesterName: customerId === undefined ? null : (people.get(customerId)?.name ?? null),
      tags: tags.get(row.id) ?? [],
    };
  });
}

// Quem recebe chamados de cada setor presente nas linhas (um cálculo por setor distinto, sem N+1: o diretório
// fica em cache) e a sugestão = o menos carregado.
async function allocationFor(rows: QueueRow[], loads: Map<number, { open: number; waiting: number }>): Promise<AllocationOptions> {
  const groupIds = [...new Set(rows.map((row) => row.groupId))];
  const lists = await Promise.all(groupIds.map((groupId) => assigneesFor(groupId)));
  const byGroup: Record<number, AssigneeOption[]> = {};
  const suggestedByGroup: Record<number, number | null> = {};
  groupIds.forEach((groupId, index) => {
    const options: AssigneeOption[] = lists[index].map((person) => {
      const load = loads.get(person.id);
      return { id: person.id, name: person.name, open: load?.open ?? null, waiting: load?.waiting ?? null };
    });
    byGroup[groupId] = options;
    const known = options.filter((option): option is AssigneeOption & { open: number } => option.open !== null);
    suggestedByGroup[groupId] = pickLeastLoaded(known.map((option) => ({ id: option.id, open: option.open, waiting: option.waiting ?? 0 })))?.id ?? null;
  });
  return { byGroup, suggestedByGroup };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function deadlineOf(ticket: ZammadExpandedTicket): string | null {
  const value = (ticket as unknown as Record<string, unknown>)[DEADLINE_FIELD];
  if (typeof value !== "string" || !value) return null;
  const instant = new Date(value);
  return Number.isNaN(instant.getTime()) ? null : instant.toISOString();
}

function ownerOf(ticket: ZammadExpandedTicket): number | null {
  return isUnassigned(ticket.owner_id) ? null : ticket.owner_id;
}

// Quando o chamado ENTROU em Finalizado: o registro do banco (início do intervalo atual em Finalizado) e, sem ele, a
// data de encerramento do Zammad (`close_at`) ou a última atualização.
function closedAtOf(ticket: ZammadExpandedTicket): Date {
  const raw = (ticket as unknown as Record<string, unknown>).close_at;
  const at = typeof raw === "string" ? Date.parse(raw) : Number.NaN;
  return new Date(Number.isNaN(at) ? ticket.updated_at : raw as string);
}

// Início do gestor (v1.18.0): os números de agora (leitura da equipe em cache) e o histórico registrado no banco do
// Colabora. As regras ficam em shared/manager-insights.ts (puro); aqui só se junta e filtra. O banco indisponível não
// derruba a tela: os blocos de histórico mostram que estão indisponíveis.
export async function getManagerDashboard(requester: Requester, input: ManagerDashboardInput = {}): Promise<ManagerDashboardOutcomeResult> {
  const days = input.days ?? DEFAULT_PERIOD;
  const basis = input.basis ?? "uteis";
  const [raw, options, team, schema, calendar] = await Promise.all([
    loadManagerSnapshot(requester, { includeClosed: true }),
    loadAgentOptions(),
    teamFor(requester),
    loadSchema(),
    loadBusinessCalendar(),
  ]);
  if (!raw.success) return raw;
  const now = new Date();
  const nowMs = now.getTime();

  // Setores: os que a pessoa gerencia e os que aparecem nos chamados que ela enxerga.
  // Chamados de teste (regras em shared/test-tickets.ts) não entram em nenhuma conta desta tela, e o histórico do banco
  // só conta chamados que a pessoa enxerga agora (statsScope).
  const scope = statsScope(raw.data);
  const real = scope.isCountable;
  const everything = [...new Map([...raw.data.unassigned, ...raw.data.perMember.flat()].filter(real).map((ticket) => [ticket.id, ticket])).values()];
  // Nomes crus do Zammad ("Pai::Filho"): a árvore de setores agrupa pelo principal (shared/sector-tree.ts).
  const rawNames = new Map<number, string>();
  if (schema.success) for (const group of schema.data.groups) rawNames.set(group.id, group.name);
  for (const ticket of everything) if (!rawNames.has(ticket.group_id)) rawNames.set(ticket.group_id, ticket.group);
  const groupIds = [...new Set([...team.groupIds, ...everything.filter(isOpenTicket).map((ticket) => ticket.group_id)])];
  const sectors = buildSectorTree(groupIds.map((id) => ({ id, name: rawNames.get(id) ?? `Setor #${id}` })));
  const selection = normalizeSelection(sectors, { groupId: input.groupId, area: input.area });
  // Número de cada chip do filtro (v1.33.6): chamados em aberto do grupo, com qualquer setor escolhido.
  const openByGroup: Record<number, number> = {};
  for (const ticket of everything) if (isOpenTicket(ticket)) openByGroup[ticket.group_id] = (openByGroup[ticket.group_id] ?? 0) + 1;
  const chosen = selectedGroupIds(sectors, selection);
  const inGroup = (ticket: ZammadExpandedTicket) => chosen === null || chosen.includes(ticket.group_id);
  const selectedGroups = chosen ?? groupIds;

  const tickets = everything.filter(inGroup);
  const open = tickets.filter(isOpenTicket);
  const closed = tickets.filter((ticket) => !isOpenTicket(ticket));
  const memberIndex = raw.data.members
    .map((member, index) => ({ member, index }))
    .filter(({ member }) => chosen === null || (team.memberGroups[member.id] ?? []).some((id) => chosen.includes(id)));
  const members = memberIndex.map(({ member }) => member);
  const perMemberOpen = memberIndex.map(({ index }) => (raw.data.perMember[index] ?? []).filter((ticket) => isOpenTicket(ticket) && inGroup(ticket) && real(ticket)));
  const assigned = perMemberOpen.flat();

  // Números de agora: "Aguardando decisão" segue o critério da Fila (com ou sem responsável).
  const decision = open.filter(isAwaitingDecision);
  const kpis = summarizeManager(decision.map(toKpiTicket), assigned.map(toKpiTicket), nowMs);
  const deadlines = deadlineSummary(
    open.map((ticket) => ({ step: flowStepOf(ticket.state), ownerId: ownerOf(ticket), deadline: deadlineOf(ticket) })),
    now,
    calendar,
  );
  const loads = stageLoads(members, perMemberOpen);

  // Histórico registrado (duas janelas: a atual e a anterior, para comparar o tempo até finalizar).
  const since = new Date(nowMs - days * DAY_MS);
  const previousSince = new Date(nowMs - 2 * days * DAY_MS);
  let rows: TicketIntervalRow[] = [];
  let available = true;
  try {
    rows = countableRows(await listIntervalsByGroups(selectedGroups, previousSince), scope.visibleIds, scope.testIds);
  } catch {
    available = false;
    console.warn("[colabora] banco dos cronometros indisponivel (inicio do gestor)");
  }

  // Finalizados: do banco (intervalo atual em Finalizado) e, para quem ainda não tem registro, da leitura do Zammad.
  const finishedAt = new Map<number, Date>();
  const stepSince = new Map<number, Date>();
  for (const row of rows) {
    if (row.endedAt !== null) continue;
    if (flowStepOf(row.stateName) === "finalizado") finishedAt.set(row.ticketId, row.startedAt);
    else stepSince.set(row.ticketId, row.startedAt);
  }
  for (const ticket of closed) if (flowStepOf(ticket.state) === "finalizado" && !finishedAt.has(ticket.id)) finishedAt.set(ticket.id, closedAtOf(ticket));
  const openIds = new Set(open.map((ticket) => ticket.id));
  for (const id of openIds) finishedAt.delete(id);
  // Finalizados e entraram saem do MESMO conjunto (os chamados do setor escolhido que contam): um registro do banco de
  // chamado fora dele (outro setor hoje) não vira "finalizado" sem ter como ter "entrado".
  const countedIds = new Set(tickets.map((ticket) => ticket.id));
  for (const id of [...finishedAt.keys()]) if (!countedIds.has(id)) finishedAt.delete(id);

  const createdAt = new Map(tickets.map((ticket) => [ticket.id, new Date(ticket.created_at)]));
  const flow = flowSeries(
    tickets.map((ticket) => new Date(ticket.created_at)),
    [...finishedAt.values()],
    { now, days, timezone: calendar.timezone },
  );
  const leadItems = (from: Date, to: Date) =>
    [...finishedAt.entries()].flatMap(([id, at]) => {
      const created = createdAt.get(id);
      return created && at.getTime() >= from.getTime() && at.getTime() < to.getTime() ? [{ createdAt: created, finishedAt: at }] : [];
    });
  const current = leadItems(since, new Date(nowMs + 1));
  const leadTime = {
    currentS: leadTimeSeconds(current, basis, calendar),
    previousS: leadTimeSeconds(leadItems(previousSince, since), basis, calendar),
    finished: current.length,
    // "1 dia" na unidade escolhida: a jornada útil do calendário ou 24 h.
    daySeconds: basis === "uteis" ? businessDaySeconds(calendar) : 86_400,
  };
  const stages = available ? stageBars(aggregateSectorTimers(rows, { now, calendar, basis, since }).steps) : null;

  // Precisa de você: o motivo de cada chamado; só os primeiros ganham solicitante, tags e opções de alocação.
  const byId = new Map(open.map((ticket) => [ticket.id, ticket]));
  const attention = attentionItems(
    open.map((ticket) => ({
      id: ticket.id,
      state: ticket.state ?? "",
      step: flowStepOf(ticket.state),
      ownerId: ownerOf(ticket),
      deadline: deadlineOf(ticket),
      priority: ticket.priority ?? "",
      createdAt: ticket.created_at,
      updatedAt: ticket.updated_at,
      customerWaiting: isCustomerWaiting(ticket),
    })),
    { now, calendar, stepSince },
  );
  const byReason: Partial<Record<AttentionReason, number>> = {};
  for (const item of attention) byReason[item.reason] = (byReason[item.reason] ?? 0) + 1;
  const top = attention.slice(0, ATTENTION_TOP);
  const ownerNames = new Map(raw.data.members.map((member) => [member.id, member.name]));
  const estimates = await loadEstimateOptions();
  const bare = top.flatMap((item) => {
    const ticket = byId.get(item.id);
    const row = ticket ? toRow(ticket, nowMs, ownerNames, estimates, hasFlow(options)) : null;
    return row ? [row] : [];
  });
  const loadMap = loadsOf({ now: nowMs, members: raw.data.members, queue: [], unassignedClosed: [], perMember: raw.data.perMember.map((list) => list.filter(isOpenTicket)) });
  // Tempo e prazo: uma leitura do banco para os chamados da equipe em atendimento (Agora no setor) e os da lista.
  const budgetSource = new Map([...assigned, ...top.flatMap((item) => byId.get(item.id) ?? [])].map((ticket) => [ticket.id, ticket]));
  const budgets = await loadTicketBudgets([...budgetSource.values()], { calendar, estimates, now });
  const [completed, allocation] = await Promise.all([completeRows(requester, bare, byId), allocationFor(bare, loadMap)]);
  const reasons = new Map(top.map((item) => [item.id, item]));
  const items = completed.map((row) => ({ ...row, budget: budgets.get(row.id) ?? null, reason: reasons.get(row.id)?.reason ?? "decisao", waitMs: reasons.get(row.id)?.waitMs ?? 0 }));
  const nowMembers = nowInSector(members, perMemberOpen, budgets, rows);

  // O que falta registrar (o handler registra depois de responder; a tela mostra quantos faltam).
  let pendingTickets: ZammadExpandedTicket[] = [];
  if (available) {
    try {
      pendingTickets = await pendingHistory(coverageCandidates(everything, selectedGroups, now));
    } catch {
      available = false;
    }
  }

  return {
    success: true,
    data: {
      data: {
        filters: { sectors, selection, days, basis, openByGroup },
        kpis,
        deadlines,
        flow: { ...flow, openNow: open.length },
        leadTime,
        stages: available ? stages : null,
        loads,
        attention: { total: attention.length, byReason, items },
        allocation,
        flowStateIds: flowStateIdsOf(options),
        history: { available, pending: pendingTickets.length },
        now: nowMembers,
        calendar: serializeCalendar(calendar),
        measuredAt: now.toISOString(),
      },
      pendingTickets,
    },
  };
}

// A fila do gestor. Duas formas, uma por chamada (`input.bucket`):
//   - "abertos" (a aba inicial): TODOS os chamados abertos, agrupados por etapa na ordem do fluxo. Cada etapa traz
//     as 10 (OVERVIEW_PER_STAGE) primeiras linhas (as demais ficam na aba da etapa, com o total no subtítulo), sem tags;
//   - uma etapa: as linhas dela, com solicitante e tags.
// Para ser rápida:
//   - as contagens vêm das buscas (1 + N, em paralelo), sem nenhuma leitura extra;
//   - solicitante (e tags, nas abas de etapa) só para as linhas que vão para a tela;
//   - os encerrados de cada agente só são buscados na aba Finalizado (fora dela, a contagem dessa aba é
//     desconhecida: `uncounted`).
export async function getQueueBoard(requester: Requester, input: GetQueueBoardInput = {}): Promise<GetQueueBoardResult> {
  const bucket = input.bucket ?? OPEN_TAB;
  const sort = input.sort ?? "idade";
  const includeClosed = bucket === "finalizado";
  const [snapshot, options, calendar] = await Promise.all([loadSnapshot(requester, { includeClosed }), loadAgentOptions(), loadBusinessCalendar()]);
  if (!snapshot.success) return snapshot;
  const { now, queue, unassignedClosed, perMember, members } = snapshot.data;

  // Encerrados sem responsável só entram se forem do fluxo (Finalizado).
  const flowClosed = unassignedClosed.filter((ticket) => flowStepOf(ticket.state) !== null);
  const byId = new Map<number, ZammadExpandedTicket>();
  for (const ticket of [...queue, ...flowClosed, ...perMember.flat()]) byId.set(ticket.id, ticket);
  const ownerNames = new Map(members.map((member) => [member.id, member.name]));
  const estimates = await loadEstimateOptions();
  const all = [...byId.values()].flatMap((ticket) => toRow(ticket, now, ownerNames, estimates, hasFlow(options)) ?? []);

  const counts = countBuckets(all);
  const uncounted: QueueBucket[] = includeClosed ? [] : ["finalizado"];
  const loads = loadsOf(snapshot.data);

  // Setores agrupados pelo principal (shared/sector-tree.ts), a partir dos nomes crus do Zammad ("Pai::Filho").
  const rawGroup = new Map<number, string>();
  for (const ticket of byId.values()) rawGroup.set(ticket.group_id, ticket.group);
  const treeOf = (chips: SectorChip[]) => buildSectorTree(chips.map((chip) => ({ id: chip.id, name: rawGroup.get(chip.id) ?? chip.name })));

  let pool: QueueRow[];
  let sectors: SectorChip[];
  let filteredCounts = counts;
  let shown: QueueRow[];
  if (bucket === OPEN_TAB) {
    pool = all.filter((row) => row.bucket !== "finalizado");
    sectors = sectorChips(pool);
    const chosen = selectedGroupIds(treeOf(sectors), { groupId: input.groupId, area: input.area });
    if (chosen !== null) {
      pool = pool.filter((row) => chosen.includes(row.groupId));
      filteredCounts = countBuckets(pool);
    }
    // Faixa de prazo (dos gráficos do Início): só os chamados em atendimento naquela faixa.
    if (input.deadline !== undefined) {
      const at = new Date(now);
      pool = pool.filter((row) => deadlineBucketOf(row, at, calendar) === input.deadline);
      filteredCounts = countBuckets(pool);
    }
    shown = OPEN_STAGES.flatMap((stage) => sortQueue(pool.filter((row) => row.bucket === stage.key), sort).slice(0, OVERVIEW_PER_STAGE));
  } else {
    pool = sortQueue(all.filter((row) => row.bucket === bucket), "idade");
    if (bucket === "finalizado") {
      const updated = (row: QueueRow) => byId.get(row.id)?.updated_at ?? "";
      pool = [...pool].sort((a, b) => updated(b).localeCompare(updated(a))).slice(0, FINISHED_LIMIT);
    }
    sectors = sectorChips(pool);
    shown = pool;
  }

  const withTags = bucket !== OPEN_TAB && bucket !== "finalizado";
  const [completed, allocation, budgets] = await Promise.all([
    completeRows(requester, shown, byId, withTags),
    allocationFor(shown, loads),
    bucket === "finalizado" ? Promise.resolve(new Map<number, TimeBudget>()) : loadTicketBudgets(shown.flatMap((row) => byId.get(row.id) ?? []), { calendar, estimates, now: new Date(now) }),
  ]);
  const items = completed.map((row) => ({ ...row, budget: budgets.get(row.id) ?? null }));
  return {
    success: true,
    data: {
      bucket,
      items,
      sectors,
      sectorTree: treeOf(sectors),
      allocation,
      counts,
      filteredCounts,
      uncounted,
      flowStateIds: flowStateIdsOf(options),
      calendar: serializeCalendar(calendar),
    },
  };
}

// Agora no setor (v1.19.0): por agente, o chamado Em andamento (o iniciado por último, se houver mais de um), o tempo e
// prazo dos demais e, para quem não tem nada Em andamento, quando saiu do último (intervalos registrados).
function nowInSector(
  members: readonly { id: number; name: string }[],
  perMember: readonly (readonly ZammadExpandedTicket[])[],
  budgets: ReadonlyMap<number, TimeBudget>,
  intervals: readonly TicketIntervalRow[],
): NowMember[] {
  return members.map((member, index) => {
    const tickets = perMember[index] ?? [];
    const startOf = (ticket: ZammadExpandedTicket) => budgets.get(ticket.id)?.stepSince ?? ticket.updated_at;
    const working = tickets.filter((ticket) => flowStepOf(ticket.state) === "em_andamento").sort((a, b) => startOf(b).localeCompare(startOf(a)));
    const currentTicket = working[0];
    const currentBudget = currentTicket ? budgets.get(currentTicket.id) : undefined;
    let idleSince: string | null = null;
    if (!currentTicket) {
      for (const row of intervals) {
        if (row.agentId !== member.id || row.endedAt === null || flowStepOf(row.stateName) !== "em_andamento") continue;
        const ended = row.endedAt.toISOString();
        if (idleSince === null || ended > idleSince) idleSince = ended;
      }
    }
    return {
      id: member.id,
      name: member.name,
      current: currentTicket && currentBudget ? { id: currentTicket.id, number: String(currentTicket.number), title: currentTicket.title, budget: currentBudget } : null,
      others: tickets.flatMap((ticket) => (ticket.id === currentTicket?.id ? [] : (budgets.get(ticket.id) ?? []))),
      open: tickets.length,
      paused: tickets.filter((ticket) => flowStepOf(ticket.state) === "em_pausa").length,
      idleSince,
    };
  });
}

// O Zammad tem os estados do fluxo da FEM (não é um Zammad genérico).
function hasFlow(options: Awaited<ReturnType<typeof loadAgentOptions>>): boolean {
  return Object.keys(flowStateIdsOf(options)).length > 0;
}

function flowStateIdsOf(options: Awaited<ReturnType<typeof loadAgentOptions>>): Partial<Record<FlowStep, number>> {
  const ids: Partial<Record<FlowStep, number>> = {};
  if (!options.success) return ids;
  for (const state of options.data.states) {
    const step = flowStepOf(state.name);
    if (step) ids[step] = state.id;
  }
  return ids;
}

// Carga por agente, para a dica "menos carregado" do detalhe do chamado. Vem da leitura compartilhada (em cache), então
// não custa N buscas a cada abertura de chamado e acompanha as atribuições (toda escrita descarta o cache).
export async function getTeamLoads(requester: Requester): Promise<GetTeamLoadsResult> {
  const snapshot = await loadSnapshot(requester);
  if (!snapshot.success) return snapshot;
  const loads: TeamLoads = {};
  for (const [id, load] of loadsOf(snapshot.data)) loads[id] = load;
  return { success: true, data: loads };
}
