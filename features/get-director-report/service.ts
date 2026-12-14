import { loadDirUsers, managersOfGroup } from "../../shared/directory";
import { loadBusinessCalendar } from "../../shared/calendar";
import { buildSectorReport, openBalanceSeries, openPauseByTicket, openStateByTicket, openTicketLines, pausedTicketLines, rankReportRows, reportFlow, resolveListWindow, stateBreakdown, type ReportTicket, type ReportTicketInfo } from "../../shared/sector-report";
import { businessDaySeconds } from "../../shared/business-hours";
import { PAUSE_REASON_FIELD } from "../../shared/flow";
import { OTHER_PAUSE_REASON, PAUSE_DETAIL_NOTE_KIND, pauseReasonText } from "../../shared/pause-reason";
import { latestPluginNotes } from "../../shared/ticket-store";
import { stageBars, type StageBar } from "../../shared/manager-insights";
import { aggregateSectorTimers } from "../../shared/sector-timers";
import { listIntervalsByGroups } from "../../shared/ticket-store";
import { countableRows } from "../../shared/test-tickets";
import { flattenOptions } from "../../shared/workflow";
import { isSelfResolvedTicket } from "../../shared/self-service";
import { readTestRules } from "../../shared/test-rules";
import { testTicketIds, withoutTestGroups } from "../../shared/test-tickets";
import { searchTestTicketIds, searchTicketsByGroup } from "../../shared/ticket-search";
import { formatGroupName } from "../../shared/format";
import { failure } from "../../shared/results";
import { loadSchema } from "../../shared/schema";
import type { Requester } from "../../shared/requester";
import type { DirectorReportData, DirectorReportInput, GetDirectorReportResult, PausedSector } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
// Chamados listados por setor na tela (o total real vem junto).
const TICKET_LIST_LIMIT = 60;

// Nomes dos gestores de cada linha (chave da linha → nomes, sem repetir e em ordem alfabética).
async function managerNamesFor(rows: readonly { key: string; groupIds: number[] }[]): Promise<Record<string, string[]>> {
  const users = await loadDirUsers();
  const nameOf = new Map((users ?? []).map((user) => [user.id, user.name]));
  const byGroup = new Map<number, number[]>();
  for (const id of new Set(rows.flatMap((row) => row.groupIds))) byGroup.set(id, await managersOfGroup(id));
  const result: Record<string, string[]> = {};
  for (const row of rows) {
    const names = new Set(row.groupIds.flatMap((id) => byGroup.get(id) ?? []).flatMap((userId) => nameOf.get(userId) ?? []));
    result[row.key] = [...names].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }
  return result;
}

// Relatório dos setores (v1.27.0). Quem pode ver já foi decidido em shared/report-access.ts; `requester` é QUEM LÊ (o Diretor
// Geral ou a conta da integração). Lê os chamados de cada setor em nome dele (o Zammad devolve só o
// que o papel dele enxerga) e entrega NÚMEROS por setor, sem nenhum chamado individual. Chamados de teste e resolvidos
// na abertura ficam fora, como em toda estatística do plugin.
export async function getDirectorReport(requester: Requester, input: DirectorReportInput): Promise<GetDirectorReportResult> {
  const [schema, calendar, rules] = await Promise.all([loadSchema(), loadBusinessCalendar(), readTestRules()]);
  if (!schema.success) return failure("report_unavailable", "Não foi possível ler os setores agora. Tente de novo em instantes.");
  // Setores de teste (regra do setting `colabora.test-rules`) não viram linha nem entram nos totais.
  const groups = withoutTestGroups(schema.data.groups.filter((group) => group.active !== false), rules).map((group) => ({ id: group.id, name: group.name }));

  const [found, tagged] = await Promise.all([
    Promise.all(groups.map((group) => searchTicketsByGroup(requester, group.id))),
    rules.tags.length > 0 ? searchTestTicketIds(requester, rules.tags) : Promise.resolve({ success: true as const, data: [] as number[] }),
  ]);
  if (found.some((result) => !result.success) || !tagged.success) return failure("report_unavailable", "Não foi possível ler os chamados dos setores agora. Tente de novo em instantes.");

  const all = found.flatMap((result) => (result.success ? result.data.tickets : []));
  const tests = testTicketIds(all, rules, new Set(tagged.data));
  const countable = all.filter((ticket) => !tests.has(ticket.id) && !isSelfResolvedTicket(ticket));
  const truncatedSectors = groups.filter((_, index) => { const result = found[index]; return result?.success && result.data.truncated; }).map((group) => formatGroupName(group.name));

  const now = new Date();
  const report = buildSectorReport(groups, countable as ReportTicket[], { now, days: input.days, basis: input.basis, calendar });
  const node = input.area === undefined ? undefined : report.tree.find((candidate) => candidate.area === input.area);
  const rows = node ? (report.children[node.area] ?? []) : report.areas;
  const total = node ? (report.areas.find((row) => row.key === node.area) ?? report.total) : report.total;

  // Série e etapas do conjunto mostrado (todos os setores ou o setor aberto). A série sai da leitura por setor; as etapas
  // e os motivos de pausa, dos registros do banco: banco fora do ar não derruba a tela (os blocos dizem que faltam).
  const scopeIds = new Set(total.groupIds);
  const scoped = (countable as ReportTicket[]).filter((ticket) => scopeIds.has(ticket.group_id));
  const flow = reportFlow(scoped, { now, days: input.days, timezone: calendar.timezone });
  let stages: StageBar[] | null = null;
  const stagesByArea: Record<string, StageBar[]> = {};
  // Rótulos das opções do motivo da pausa: do esquema do Zammad (não dependem do banco).
  const pauseLabels = new Map(flattenOptions(schema.data.attributes.find((attribute) => attribute.name === PAUSE_REASON_FIELD)?.data_option?.options).map((option) => [option.value, option.label]));
  let openPauses = new Map<number, { reason: string; since: Date }>();
  let stateSince = new Map<number, { state: string; since: Date }>();
  try {
    const visible = new Set(countable.map((ticket) => ticket.id));
    const intervals = countableRows(await listIntervalsByGroups(total.groupIds, new Date(now.getTime() - input.days * DAY_MS)), visible, new Set<number>());
    stages = stageBars(aggregateSectorTimers(intervals, { now, calendar, basis: input.basis, since: new Date(now.getTime() - input.days * DAY_MS) }).steps);
    openPauses = openPauseByTicket(intervals);
    stateSince = openStateByTicket(intervals);
    const since = new Date(now.getTime() - input.days * DAY_MS);
    for (const area of report.areas) {
      const ids = new Set(area.groupIds);
      const own = intervals.filter((row) => row.groupId !== null && ids.has(row.groupId));
      if (own.length > 0) stagesByArea[area.key] = stageBars(aggregateSectorTimers(own, { now, calendar, basis: input.basis, since }).steps);
    }
  } catch {
    console.warn("[colabora] banco dos cronometros indisponivel (relatorio do diretor)");
  }

  // Gestor de cada linha: quem tem o setor como dono e é gestor no Zammad (shared/directory.ts). Falha de leitura = sem gestor.
  const managers = await managerNamesFor([...report.areas, ...Object.values(report.children).flat()]);
  const listWindow = resolveListWindow(input.listWindow ?? {}, now);
  const breakdown = { ...stateBreakdown(countable as ReportTicket[], listWindow), kind: listWindow.kind, de: listWindow.de, ate: listWindow.ate, invalid: listWindow.invalid };
  const balance = openBalanceSeries(scoped, { now, days: input.days, timezone: calendar.timezone });

  // Chamados em aberto e em pausa de cada setor principal. Aqui a tela mostra chamados individuais (número, título,
  // responsável, idade), mas NUNCA o solicitante.
  const userNames = new Map(((await loadDirUsers()) ?? []).map((user) => [user.id, user.name]));
  const tickets: DirectorReportData["tickets"] = {};
  const pauses: PausedSector[] = [];
  // Razão escrita do "Outro" (anotação do plugin). Banco fora do ar: fica só "Outro".
  const otherIds = (countable as ReportTicketInfo[]).filter((ticket) => (ticket as unknown as Record<string, unknown>)[PAUSE_REASON_FIELD] === OTHER_PAUSE_REASON).map((ticket) => ticket.id);
  let details = new Map<number, string>();
  try {
    details = new Map([...(await latestPluginNotes(otherIds, PAUSE_DETAIL_NOTE_KIND))].map(([id, note]) => [id, note.note]));
  } catch {
    console.warn("[colabora] razoes do motivo Outro indisponiveis (relatorio do diretor)");
  }
  for (const area of report.areas) {
    const ids = new Set(area.groupIds);
    const own = (countable as ReportTicketInfo[]).filter((ticket) => ids.has(ticket.group_id));
    if (area.open > 0) tickets[area.key] = openTicketLines(own, { now, calendar, ownerNames: userNames, stateSince, limit: TICKET_LIST_LIMIT });
    const paused = pausedTicketLines(own, openPauses, { now, ownerNames: userNames }).map((line) => ({ ...line, reasonLabel: pauseReasonText(line.reason, pauseLabels, details.get(line.id)) ?? "Sem motivo informado" }));
    if (paused.length === 0) continue;
    // A contagem do setor agrupa pela opção ("Outro"), não pelo texto de cada um.
    const counts = new Map<string, number>();
    for (const line of paused) {
      const group = pauseReasonText(line.reason, pauseLabels) ?? "Sem motivo informado";
      counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    pauses.push({ key: area.key, label: area.label, count: paused.length, reasons: [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR")), tickets: paused });
  }
  pauses.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"));

  return {
    success: true,
    data: {
      breakdown,
      children: report.children,
      managers,
      balance,
      days: input.days,
      basis: input.basis,
      area: node ? { key: node.area, label: node.label } : null,
      total,
      rows: rankReportRows(rows),
      truncatedSectors,
      flow,
      stages,
      stagesByArea,
      pauses,
      tickets,
      daySeconds: input.basis === "uteis" ? businessDaySeconds(calendar) : 86_400,
      measuredAt: now.toISOString(),
    },
  };
}
