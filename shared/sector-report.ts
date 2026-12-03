import type { BusinessCalendar } from "./business-hours";
import { DEADLINE_FIELD } from "./deadline";
import { flowStepOf, type FlowStep } from "./flow";
import { isUnassigned } from "./access-rules";
import { deadlineBucketOf, leadTimeSeconds, type LeadItem } from "./manager-insights";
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
  const row: SectorReportRow = { key, label, groupIds, open: 0, inDecision: 0, inService: 0, withRequester: 0, unassigned: 0, overdue: 0, dueSoon: 0, entered: 0, finished: 0, leadTimeS: null };
  const lead: LeadItem[] = [];

  for (const ticket of tickets) {
    const created = new Date(ticket.created_at);
    if (created.getTime() >= since) row.entered += 1;

    if (!isOpenTicket(ticket)) {
      const finished = finishedAt(ticket);
      if (finished.getTime() >= since && finished.getTime() <= options.now.getTime()) {
        row.finished += 1;
        if (!Number.isNaN(created.getTime())) lead.push({ createdAt: created, finishedAt: finished });
      }
      continue;
    }

    row.open += 1;
    const step = describeState(ticket.state ?? "").step ?? flowStepOf(ticket.state);
    const ownerId = isUnassigned(ticket.owner_id) ? null : ticket.owner_id;
    if (ownerId === null) row.unassigned += 1;
    if (isAwaitingDecision(ticket)) row.inDecision += 1;
    else if (step !== null && SERVICE_STEPS.includes(step)) row.inService += 1;
    else if (step === "aguardando_solicitante" || step === "concluido" || step === "nao_autorizado") row.withRequester += 1;

    const bucket = deadlineBucketOf({ step, ownerId, deadline: deadlineOf(ticket) }, options.now, options.calendar);
    if (bucket === "vencido") row.overdue += 1;
    else if (bucket === "em_breve") row.dueSoon += 1;
  }
  row.leadTimeS = leadTimeSeconds(lead, options.basis, options.calendar);
  return row;
}

export type SectorReport = {
  // Setores principais (resumo) e, por setor principal, as linhas dos subsetores.
  areas: SectorReportRow[];
  children: Record<string, SectorReportRow[]>;
  total: SectorReportRow;
  tree: SectorNode[];
};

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
      // O próprio setor principal (quando existe como grupo) entra como a primeira linha do detalhe.
      children[node.area] = node.groupId !== null ? [summarizeTickets(String(node.groupId), node.label, [node.groupId], ticketsOf([node.groupId]), options), ...rows] : rows;
    }
  }
  const allIds = areas.flatMap((area) => area.groupIds);
  return { areas, children, total: summarizeTickets("total", "Todos os setores", allIds, ticketsOf(allIds), options), tree };
}

// Mais chamados parados primeiro: o que pede a atenção do Diretor está no topo (vencidos, depois sem responsável, depois abertos).
export function rankReportRows(rows: readonly SectorReportRow[]): SectorReportRow[] {
  return [...rows].sort((a, b) => b.overdue - a.overdue || b.unassigned - a.unassigned || b.open - a.open || a.label.localeCompare(b.label, "pt-BR"));
}
