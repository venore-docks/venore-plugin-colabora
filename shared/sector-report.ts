import { localDate, type BusinessCalendar } from "./business-hours";
import type { DirectorThresholds } from "./director-thresholds";
import { DEADLINE_FIELD } from "./deadline";
import { flowStepOf, type FlowStep } from "./flow";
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

// ── Situação, ordem e frase principal (Visão da direção, fase 2) ──────────────────────────────────────────────────────

export type Situation = "critico" | "atencao" | "em_dia";

export const SITUATION_LABELS: Record<Situation, string> = { critico: "Crítico", atencao: "Atenção", em_dia: "Em dia" };

const DAY_S = 24 * 60 * 60;

// A situação vem dos limites configurados (shared/director-thresholds.ts), nunca de números fixos aqui.
export function situationOf(row: Pick<SectorReportRow, "overdue" | "unassigned" | "oldestUnassignedS">, thresholds: DirectorThresholds): Situation {
  const unassignedTooLong = row.unassigned > 0 && row.oldestUnassignedS !== null && row.oldestUnassignedS > thresholds.critUnassignedDays * DAY_S;
  if (row.overdue >= thresholds.critOverdue || unassignedTooLong) return "critico";
  return row.overdue > 0 || row.unassigned > 0 ? "atencao" : "em_dia";
}

const SITUATION_ORDER: Record<Situation, number> = { critico: 0, atencao: 1, em_dia: 2 };

// Do mais crítico ao menos: situação, depois vencidos, sem responsável e em aberto.
export function rankByAttention<Row extends SectorReportRow>(rows: readonly Row[], thresholds: DirectorThresholds): Row[] {
  return [...rows].sort(
    (a, b) =>
      SITUATION_ORDER[situationOf(a, thresholds)] - SITUATION_ORDER[situationOf(b, thresholds)] ||
      b.overdue - a.overdue ||
      b.unassigned - a.unassigned ||
      b.open - a.open ||
      a.label.localeCompare(b.label, "pt-BR"),
  );
}

export type Headline =
  | { kind: "em_dia"; open: number }
  | { kind: "unico_vencido"; sector: string; managers: string[] }
  | { kind: "maior_problema"; sector: string; overdue: number; unassigned: number; oldestUnassignedDays: number | null; managers: string[]; others: string[]; moreOthers: number };

const MAX_OTHERS = 3;

// O maior problema da instituição, considerando vencidos E sem responsável. `ranked` vem de `rankByAttention`;
// `managers` = nomes do gestor de cada linha (chave da linha).
export function headlineOf(ranked: readonly SectorReportRow[], total: Pick<SectorReportRow, "open" | "overdue" | "unassigned">, managers: Readonly<Record<string, readonly string[]>>, thresholds: DirectorThresholds): Headline {
  const withProblem = ranked.filter((row) => situationOf(row, thresholds) !== "em_dia");
  const worst = withProblem[0];
  if (!worst) return { kind: "em_dia", open: total.open };
  if (total.overdue === 1 && total.unassigned === 0) return { kind: "unico_vencido", sector: worst.label, managers: [...(managers[worst.key] ?? [])] };
  const others = withProblem.slice(1);
  return {
    kind: "maior_problema",
    sector: worst.label,
    overdue: worst.overdue,
    unassigned: worst.unassigned,
    oldestUnassignedDays: worst.oldestUnassignedS === null ? null : Math.floor(worst.oldestUnassignedS / DAY_S),
    managers: [...(managers[worst.key] ?? [])],
    others: others.slice(0, MAX_OTHERS).map((row) => row.label),
    moreOthers: Math.max(0, others.length - MAX_OTHERS),
  };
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
