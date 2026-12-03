import { isDirectorFor } from "../../shared/directory";
import { loadBusinessCalendar } from "../../shared/calendar";
import { buildSectorReport, rankReportRows, type ReportTicket } from "../../shared/sector-report";
import { isSelfResolvedTicket } from "../../shared/self-service";
import { readTestRules } from "../../shared/test-rules";
import { testTicketIds } from "../../shared/test-tickets";
import { searchTestTicketIds, searchTicketsByGroup } from "../../shared/ticket-search";
import { formatGroupName } from "../../shared/format";
import { failure } from "../../shared/results";
import { loadSchema } from "../../shared/schema";
import type { Requester } from "../../shared/requester";
import type { DirectorReportInput, GetDirectorReportResult } from "./types";

// Relatório dos setores (v1.27.0): só o Diretor Geral. Lê os chamados de cada setor em nome dele (o Zammad devolve só o
// que o papel dele enxerga) e entrega NÚMEROS por setor, sem nenhum chamado individual. Chamados de teste e resolvidos
// na abertura ficam fora, como em toda estatística do plugin.
export async function getDirectorReport(requester: Requester, input: DirectorReportInput): Promise<GetDirectorReportResult> {
  if (!(await isDirectorFor(requester))) return failure("forbidden_report", "O relatório dos setores é do Diretor Geral.");

  const [schema, calendar, rules] = await Promise.all([loadSchema(), loadBusinessCalendar(), readTestRules()]);
  if (!schema.success) return failure("report_unavailable", "Não foi possível ler os setores agora. Tente de novo em instantes.");
  const groups = schema.data.groups.filter((group) => group.active !== false).map((group) => ({ id: group.id, name: group.name }));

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

  return {
    success: true,
    data: {
      days: input.days,
      basis: input.basis,
      area: node ? { key: node.area, label: node.label } : null,
      total: node ? (report.areas.find((row) => row.key === node.area) ?? report.total) : report.total,
      rows: rankReportRows(rows),
      truncatedSectors,
      measuredAt: now.toISOString(),
    },
  };
}
