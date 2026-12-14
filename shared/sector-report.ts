import { localDate, type BusinessCalendar } from "./business-hours";
import { DEADLINE_FIELD } from "./deadline";
import { flowStepOf, PAUSE_REASON_FIELD, type FlowStep } from "./flow";
import { isUnassigned } from "./access-rules";
import { deadlineBucketOf, flowSeries, leadTimeSeconds, type FlowSeries, type LeadItem } from "./manager-insights";
import { buildSectorTree, type GroupRef, type SectorNode } from "./sector-tree";
import type { TimeBasis } from "./sector-timers";
import { describeState, isAwaitingDecision, isOpenTicket } from "./ticket-state";

// Relatório dos setores para o Diretor Geral (v1.27.0). Puro: testado em sector-report.test.ts. Só números por setor,
// nunca chamado individual: o Diretor não precisa ver os chamados, precisa saber como cada setor está.
//
// Papel: o papel do Zammad cujo NOME é "Diretor Geral" (mesma convenção de "<Setor> - Administrador"). Ele precisa de
// acesso de leitura aos grupos no Zammad: o relatório só conta o que o Zammad devolve em nome dele.

export const DIRECTOR_ROLE = /^\s*diretor(a)?\s+geral\s*$/i;

export function isDirectorRoleName(name: string | null | undefined): boolean {
  return DIRECTOR_ROLE.test(name ?? "");
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Etapas em que o chamado está com a equipe do setor (já tem responsável trabalhando ou prestes a).
const SERVICE_STEPS: readonly FlowStep[] = ["atribuido", "em_andamento", "em_pausa"];

export type ReportTicket = {
  id: number;
  group_id: number;
  state: string;
  owner_id: number | null;
  created_at: string;
  updated_at: string;
};

export type SectorReportRow = {
  // Chave estável da linha: o nome do setor principal (resumo) ou o id do grupo (detalhe).
  key: string;
  label: string;
  groupIds: number[];
  open: number;
  // Aguardando decisão do gestor (Novo, Em análise, Autorizado, Reavaliação).
  inDecision: number;
  // Com a equipe (Atribuído, Em andamento, Em pausa).
  inService: number;
  // Esperando o solicitante (Aguardando solicitante, Concluído, Não autorizado).
  withRequester: number;
  // Abertos sem responsável.
  unassigned: number;
  // Prazo de entrega dos chamados em atendimento.
  overdue: number;
  dueSoon: number;
  // Na janela do período.
  entered: number;
  finished: number;
  // Mediana da abertura a Finalizado (segundos) dos finalizados na janela; null = nenhum finalizado.
  leadTimeS: number | null;
  // O mesmo, na janela de igual tamanho logo antes (para a tendência); null = nenhum finalizado lá.
  previousLeadTimeS: number | null;
  // Idade (segundos) do chamado aberto há mais tempo SEM responsável; null = nenhum sem responsável.
  oldestUnassignedS: number | null;
  // Quantos estavam em aberto no começo da janela (para a variação de "em aberto"), reconstruído das datas de abertura e
  // de encerramento. Só enxerga o que a leitura devolveu (ver `truncatedSectors`).
  previousOpen: number;
};

export type SectorReportOptions = { now: Date; days: number; basis: TimeBasis; calendar: BusinessCalendar };

function finishedAt(ticket: ReportTicket): Date {
  const raw = (ticket as unknown as Record<string, unknown>).close_at;
  const at = new Date(typeof raw === "string" && raw ? raw : ticket.updated_at);
  return Number.isNaN(at.getTime()) ? new Date(ticket.updated_at) : at;
}

function deadlineOf(ticket: ReportTicket): string | null {
  const value = (ticket as unknown as Record<string, unknown>)[DEADLINE_FIELD];
  return typeof value === "string" && value ? value : null;
}

// Uma linha a partir dos chamados de um conjunto de grupos (o chamador já filtrou por grupo, teste e autoatendimento).
export function summarizeTickets(key: string, label: string, groupIds: number[], tickets: readonly ReportTicket[], options: SectorReportOptions): SectorReportRow {
  const since = options.now.getTime() - options.days * DAY_MS;
  const row: SectorReportRow = { key, label, groupIds, open: 0, inDecision: 0, inService: 0, withRequester: 0, unassigned: 0, overdue: 0, dueSoon: 0, entered: 0, finished: 0, leadTimeS: null, previousLeadTimeS: null, oldestUnassignedS: null, previousOpen: 0 };
  const lead: LeadItem[] = [];
  const previousLead: LeadItem[] = [];
  const previousSince = since - options.days * DAY_MS;

  for (const ticket of tickets) {
    const created = new Date(ticket.created_at);
    if (created.getTime() >= since) row.entered += 1;
    // Em aberto no começo da janela: já existia e ainda não tinha sido encerrado.
    if (created.getTime() <= since && (isOpenTicket(ticket) || finishedAt(ticket).getTime() > since)) row.previousOpen += 1;

    if (!isOpenTicket(ticket)) {
      const finished = finishedAt(ticket);
      if (finished.getTime() >= since && finished.getTime() <= options.now.getTime()) {
        row.finished += 1;
        if (!Number.isNaN(created.getTime())) lead.push({ createdAt: created, finishedAt: finished });
      } else if (finished.getTime() >= previousSince && finished.getTime() < since && !Number.isNaN(created.getTime())) {
        previousLead.push({ createdAt: created, finishedAt: finished });
      }
      continue;
    }

    row.open += 1;
    const step = describeState(ticket.state ?? "").step ?? flowStepOf(ticket.state);
    const ownerId = isUnassigned(ticket.owner_id) ? null : ticket.owner_id;
    if (ownerId === null) {
      row.unassigned += 1;
      const age = Math.max(0, Math.floor((options.now.getTime() - created.getTime()) / 1000));
      if (!Number.isNaN(created.getTime()) && (row.oldestUnassignedS === null || age > row.oldestUnassignedS)) row.oldestUnassignedS = age;
    }
    if (isAwaitingDecision(ticket)) row.inDecision += 1;
    else if (step !== null && SERVICE_STEPS.includes(step)) row.inService += 1;
    else if (step === "aguardando_solicitante" || step === "concluido" || step === "nao_autorizado") row.withRequester += 1;

    const bucket = deadlineBucketOf({ step, ownerId, deadline: deadlineOf(ticket) }, options.now, options.calendar);
    if (bucket === "vencido") row.overdue += 1;
    else if (bucket === "em_breve") row.dueSoon += 1;
  }
  row.leadTimeS = leadTimeSeconds(lead, options.basis, options.calendar);
  row.previousLeadTimeS = leadTimeSeconds(previousLead, options.basis, options.calendar);
  return row;
}

// ── Tabela por setor (Visão da direção, v1.44.0) ──────────────────────────────────────────────────────────────────────

export type SectorSortKey = "label" | "open" | "unassigned" | "overdue" | "entered" | "finished" | "leadTimeS";

// Ordena as linhas da tabela pela coluna escolhida: nome em ordem alfabética, números do maior para o menor. Sem
// finalizados (tempo nulo) vai para o fim. Empate: mais em aberto primeiro, depois o nome.
export function sortSectorRows<Row extends SectorReportRow>(rows: readonly Row[], key: SectorSortKey): Row[] {
  const byName = (a: Row, b: Row) => a.label.localeCompare(b.label, "pt-BR");
  if (key === "label") return [...rows].sort(byName);
  return [...rows].sort((a, b) => (b[key] ?? -1) - (a[key] ?? -1) || b.open - a.open || byName(a, b));
}

// Variação sobre o período anterior. null = sem comparação (nunca inventar um zero).
export function variation(now: number, before: number | null): number | null {
  return before === null ? null : now - before;
}

export type BalancePoint = { label: string; open: number };

// Chamados em aberto ao longo do período, reconstruído das datas de abertura e encerramento: em cada instante, os que
// já tinham sido abertos e ainda não tinham sido encerrados. O último ponto é "agora" (= o número em aberto de hoje).
// Pontos: dia a dia em 7 dias, de 2 em 2 dias em 30, por semana em 90.
export function openBalanceSeries(tickets: readonly ReportTicket[], options: { now: Date; days: number; timezone: string }): BalancePoint[] {
  const { now, days, timezone } = options;
  const stepDays = days <= 7 ? 1 : days <= 30 ? 2 : 7;
  const points = Math.floor(days / stepDays) + 1;
  const items = tickets.map((ticket) => ({ created: new Date(ticket.created_at).getTime(), closed: isOpenTicket(ticket) ? Number.POSITIVE_INFINITY : finishedAt(ticket).getTime() })).filter((item) => !Number.isNaN(item.created));
  const series: BalancePoint[] = [];
  for (let index = 0; index < points; index += 1) {
    const at = now.getTime() - (points - 1 - index) * stepDays * DAY_MS;
    const date = localDate(timezone, at);
    series.push({ label: `${date.slice(8, 10)}/${date.slice(5, 7)}`, open: items.filter((item) => item.created <= at && item.closed > at).length });
  }
  return series;
}

// "1 setor" / "2 setores", "1 subsetor" / "2 subsetores": o plural de -or é -ores (nunca "setors").
export function countNoun(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export type PauseReasonCount = { reason: string; count: number };

// Por que os chamados estão em pausa AGORA: o motivo gravado no intervalo aberto em Em pausa (retrato do banco).
// Sem motivo gravado entra como "" (o chamador mostra "Sem motivo informado"). Mais comum primeiro.
export function pauseReasonCounts(intervals: readonly { stateName: string | null; endedAt: Date | null; motivoPausa: string | null }[]): PauseReasonCount[] {
  const counts = new Map<string, number>();
  for (const row of intervals) {
    if (row.endedAt !== null || flowStepOf(row.stateName) !== "em_pausa") continue;
    const reason = row.motivoPausa ?? "";
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  return [...counts].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason, "pt-BR"));
}

// Entraram × finalizados por dia (7 dias) ou semana (30 e 90), dos mesmos chamados da linha. Reaproveita a série do
// Início do gestor (flowSeries), só que a partir da leitura por setor, sem o banco.
export function reportFlow(tickets: readonly ReportTicket[], options: { now: Date; days: number; timezone: string }): FlowSeries {
  const entered = tickets.map((ticket) => new Date(ticket.created_at)).filter((date) => !Number.isNaN(date.getTime()));
  const finished = tickets.filter((ticket) => !isOpenTicket(ticket)).map(finishedAt);
  return flowSeries(entered, finished, options);
}

export type SectorReport = {
  // Setores principais (resumo) e, por setor principal, as linhas dos subsetores.
  areas: SectorReportRow[];
  children: Record<string, SectorReportRow[]>;
  total: SectorReportRow;
  tree: SectorNode[];
};

// Nada aberto e nada que entrou ou saiu na janela.
export function isEmptyRow(row: Pick<SectorReportRow, "open" | "entered" | "finished">): boolean {
  return row.open === 0 && row.entered === 0 && row.finished === 0;
}

// Agrupa pelo setor principal (shared/sector-tree.ts). Setor sem nenhum chamado visível continua na lista, com zeros:
// o Diretor vê que o setor existe e está vazio.
export function buildSectorReport(groups: readonly GroupRef[], tickets: readonly ReportTicket[], options: SectorReportOptions): SectorReport {
  const tree = buildSectorTree(groups);
  const byGroup = new Map<number, ReportTicket[]>();
  for (const ticket of tickets) byGroup.set(ticket.group_id, [...(byGroup.get(ticket.group_id) ?? []), ticket]);
  const ticketsOf = (ids: readonly number[]) => ids.flatMap((id) => byGroup.get(id) ?? []);

  const areas: SectorReportRow[] = [];
  const children: Record<string, SectorReportRow[]> = {};
  for (const node of tree) {
    const ids = [...(node.groupId !== null ? [node.groupId] : []), ...node.children.map((child) => child.id)];
    areas.push(summarizeTickets(node.area, node.label, ids, ticketsOf(ids), options));
    if (node.children.length > 0) {
      const rows = node.children.map((child) => summarizeTickets(String(child.id), child.label, [child.id], ticketsOf([child.id]), options));
      // O próprio setor principal (quando existe como grupo) entra como a primeira linha do detalhe, mas só se recebeu
      // chamado: setor pai com filhos em geral não recebe, e uma linha zerada entre os subsetores só atrapalha.
      const own = node.groupId !== null ? summarizeTickets(String(node.groupId), node.label, [node.groupId], ticketsOf([node.groupId]), options) : null;
      children[node.area] = own && !isEmptyRow(own) ? [own, ...rows] : rows;
    }
  }
  const allIds = areas.flatMap((area) => area.groupIds);
  return { areas, children, total: summarizeTickets("total", "Todos os setores", allIds, ticketsOf(allIds), options), tree };
}

// Mais chamados parados primeiro: o que pede a atenção do Diretor está no topo (vencidos, depois sem responsável, depois abertos).
export function rankReportRows(rows: readonly SectorReportRow[]): SectorReportRow[] {
  return [...rows].sort((a, b) => b.overdue - a.overdue || b.unassigned - a.unassigned || b.open - a.open || a.label.localeCompare(b.label, "pt-BR"));
}

// ── Chamados do setor e pausas por setor (v1.45.0) ─────────────────────────────────────────────────────────────────────

// Campos extras que o Zammad devolve na busca (expand=true) e que a lista mostra. Nunca o solicitante.
export type ReportTicketInfo = ReportTicket & { number?: string; title?: string; group?: string };

export type SectorTicketLine = {
  id: number;
  number: string;
  title: string;
  // Setor onde o chamado está (o subsetor, quando há).
  group: string;
  state: string;
  ownerName: string | null;
  // Idade desde a abertura, em segundos (calculada no servidor: a tela não depende do relógio do navegador).
  ageS: number;
  // Há quanto tempo está NESTE estado (intervalo aberto do banco). null = sem registro, ou registro de outro estado.
  stateAgeS: number | null;
  overdue: boolean;
  dueSoon: boolean;
};

// Os chamados em aberto de um conjunto de setores, do que mais pede atenção ao menos: prazo vencido, depois sem
// responsável, depois o mais antigo. `limit` corta a lista (a tela diz quantos há no total).
export function openTicketLines(tickets: readonly ReportTicketInfo[], options: { now: Date; calendar: BusinessCalendar; ownerNames: ReadonlyMap<number, string>; stateSince?: ReadonlyMap<number, { state: string; since: Date }>; limit?: number }): { lines: SectorTicketLine[]; total: number } {
  const open = tickets.filter((ticket) => isOpenTicket(ticket));
  const lines = open.map((ticket) => {
    const step = describeState(ticket.state ?? "").step ?? flowStepOf(ticket.state);
    const ownerId = isUnassigned(ticket.owner_id) ? null : ticket.owner_id;
    const bucket = deadlineBucketOf({ step, ownerId, deadline: deadlineOf(ticket) }, options.now, options.calendar);
    const created = new Date(ticket.created_at).getTime();
    const since = options.stateSince?.get(ticket.id);
    const sameState = since !== undefined && since.state.trim().toLowerCase() === (ticket.state ?? "").trim().toLowerCase();
    return {
      id: ticket.id,
      number: ticket.number ?? String(ticket.id),
      title: ticket.title ?? "",
      group: ticket.group ?? "",
      state: ticket.state,
      ownerName: ownerId === null ? null : (options.ownerNames.get(ownerId) ?? "Responsável"),
      ageS: Number.isNaN(created) ? 0 : Math.max(0, Math.floor((options.now.getTime() - created) / 1000)),
      stateAgeS: sameState ? Math.max(0, Math.floor((options.now.getTime() - since.since.getTime()) / 1000)) : null,
      overdue: bucket === "vencido",
      dueSoon: bucket === "em_breve",
    };
  });
  lines.sort((a, b) => Number(b.overdue) - Number(a.overdue) || Number(a.ownerName !== null) - Number(b.ownerName !== null) || b.ageS - a.ageS || a.id - b.id);
  return { lines: lines.slice(0, options.limit ?? lines.length), total: lines.length };
}

export type PausedTicketLine = { id: number; number: string; title: string; ownerName: string | null; reason: string; sinceS: number | null };

// Os chamados em pausa AGORA de um conjunto de setores. O motivo é o campo `motivo_pausa` do próprio chamado (o Zammad o
// devolve na busca); o intervalo aberto do banco dá o início da pausa e serve de reserva para o motivo. Sem registro, o
// início é desconhecido (null). Mais tempo em pausa primeiro.
export function pausedTicketLines(tickets: readonly ReportTicketInfo[], openPauses: ReadonlyMap<number, { reason: string; since: Date }>, options: { now: Date; ownerNames: ReadonlyMap<number, string> }): PausedTicketLine[] {
  return tickets
    .filter((ticket) => isOpenTicket(ticket) && flowStepOf(ticket.state) === "em_pausa")
    .map((ticket) => {
      const pause = openPauses.get(ticket.id);
      const current = (ticket as unknown as Record<string, unknown>)[PAUSE_REASON_FIELD];
      return {
        id: ticket.id,
        number: ticket.number ?? String(ticket.id),
        title: ticket.title ?? "",
        ownerName: isUnassigned(ticket.owner_id) ? null : (options.ownerNames.get(ticket.owner_id as number) ?? "Responsável"),
        reason: (typeof current === "string" && current.trim()) || pause?.reason || "",
        sinceS: pause ? Math.max(0, Math.floor((options.now.getTime() - pause.since.getTime()) / 1000)) : null,
      };
    })
    .sort((a, b) => (b.sinceS ?? -1) - (a.sinceS ?? -1) || a.id - b.id);
}

// Intervalos abertos em Em pausa, por chamado (o mais recente vence se houver mais de um).
export function openPauseByTicket(intervals: readonly { ticketId: number; stateName: string | null; startedAt: Date; endedAt: Date | null; motivoPausa: string | null }[]): Map<number, { reason: string; since: Date }> {
  const result = new Map<number, { reason: string; since: Date }>();
  for (const row of intervals) {
    if (row.endedAt !== null || flowStepOf(row.stateName) !== "em_pausa") continue;
    const previous = result.get(row.ticketId);
    if (!previous || row.startedAt.getTime() > previous.since.getTime()) result.set(row.ticketId, { reason: row.motivoPausa ?? "", since: row.startedAt });
  }
  return result;
}

// ── Chamados abertos no período, por situação atual (v1.46.0) ──────────────────────────────────────────────────────────

export type StateBreakdown = {
  // Chamados ABERTOS (criados) dentro do período.
  total: number;
  // Onde estão AGORA: com o gestor decidir, em atendimento, esperando o solicitante, concluídos (o solicitante ainda
  // aprova ou contesta) e finalizados. `other` = estado fora do fluxo conhecido (a soma das partes sempre fecha o total).
  withManager: number;
  inService: number;
  awaitingRequester: number;
  concluded: number;
  finalized: number;
  other: number;
};

export function stateBreakdown(tickets: readonly ReportTicket[], window: { from: Date; to: Date }): StateBreakdown {
  const result: StateBreakdown = { total: 0, withManager: 0, inService: 0, awaitingRequester: 0, concluded: 0, finalized: 0, other: 0 };
  for (const ticket of tickets) {
    const created = new Date(ticket.created_at).getTime();
    if (Number.isNaN(created) || created < window.from.getTime() || created > window.to.getTime()) continue;
    result.total += 1;
    if (!isOpenTicket(ticket)) {
      result.finalized += 1;
      continue;
    }
    const step = describeState(ticket.state ?? "").step ?? flowStepOf(ticket.state);
    if (isAwaitingDecision(ticket)) result.withManager += 1;
    else if (step !== null && SERVICE_STEPS.includes(step)) result.inService += 1;
    else if (step === "concluido") result.concluded += 1;
    else if (step === "aguardando_solicitante" || step === "nao_autorizado") result.awaitingRequester += 1;
    else result.other += 1;
  }
  return result;
}

export type ListWindowInput = { lista?: string; de?: string; ate?: string };
export type ListWindow = { kind: "7" | "30" | "custom"; from: Date; to: Date; de: string | null; ate: string | null; invalid: boolean };

const MAX_CUSTOM_DAYS = 366;
const LOCAL_OFFSET = "-03:00";

function validDate(value: string | undefined): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00${LOCAL_OFFSET}`).getTime());
}

// O período da lista: "7" e "30" contam para trás a partir de agora; com `de` e `ate` (AAAA-MM-DD, fuso de Brasília) vale o
// intervalo informado, do começo do primeiro dia ao fim do último. Intervalo inválido (fora de ordem, maior que um ano ou
// data que não existe) volta aos últimos 30 dias, com `invalid` para a tela avisar.
export function resolveListWindow(input: ListWindowInput, now: Date): ListWindow {
  const back = (days: number, kind: "7" | "30", invalid: boolean): ListWindow => ({ kind, from: new Date(now.getTime() - days * DAY_MS), to: now, de: null, ate: null, invalid });
  if (input.de !== undefined || input.ate !== undefined) {
    if (!validDate(input.de) || !validDate(input.ate)) return back(30, "30", true);
    const from = new Date(`${input.de}T00:00:00${LOCAL_OFFSET}`);
    const to = new Date(`${input.ate}T23:59:59.999${LOCAL_OFFSET}`);
    if (from.getTime() > to.getTime() || to.getTime() - from.getTime() > MAX_CUSTOM_DAYS * DAY_MS) return back(30, "30", true);
    return { kind: "custom", from, to, de: input.de, ate: input.ate, invalid: false };
  }
  return input.lista === "7" ? back(7, "7", false) : back(30, "30", false);
}

// Desde quando cada chamado está no estado atual: o intervalo ABERTO do banco (o mais recente, se houver mais de um).
export function openStateByTicket(intervals: readonly { ticketId: number; stateName: string | null; startedAt: Date; endedAt: Date | null }[]): Map<number, { state: string; since: Date }> {
  const result = new Map<number, { state: string; since: Date }>();
  for (const row of intervals) {
    if (row.endedAt !== null || !row.stateName) continue;
    const previous = result.get(row.ticketId);
    if (!previous || row.startedAt.getTime() > previous.since.getTime()) result.set(row.ticketId, { state: row.stateName, since: row.startedAt });
  }
  return result;
}
