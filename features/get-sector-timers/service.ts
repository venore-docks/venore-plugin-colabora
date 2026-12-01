import { isSupervisor } from "../../shared/access-rules";
import { loadBusinessCalendar } from "../../shared/calendar";
import { staffRoleFor, teamFor } from "../../shared/directory";
import { loadManagerSnapshot, statsScope } from "../../shared/manager-snapshot";
import { countableRows } from "../../shared/test-tickets";
import type { Requester } from "../../shared/requester";
import { failure } from "../../shared/results";
import { loadSchema } from "../../shared/schema";
import { aggregateSectorTimers } from "../../shared/sector-timers";
import { isOpenTicket } from "../../shared/ticket-state";
import { coverageCandidates } from "../../shared/history-coverage";
import { buildSectorTree, normalizeSelection, selectedGroupIds } from "../../shared/sector-tree";
import { listIntervalsByGroups, type TicketIntervalRow } from "../../shared/ticket-store";
import { pendingHistory } from "../../shared/timer-sync";
import type { GetSectorTimersResult, SectorTimersInput } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

// Painel do setor (v1.16.0): tempo por etapa a partir dos intervalos REGISTRADOS no banco do Colabora. Só gestor/admin,
// e só dos setores que ele gerencia (os mesmos da Equipe).
export async function getSectorTimers(requester: Requester, input: SectorTimersInput): Promise<GetSectorTimersResult> {
  if (!isSupervisor(await staffRoleFor(requester))) return failure("forbidden_timers", "Só o gestor vê os tempos do setor.");
  const [team, schema, calendar] = await Promise.all([teamFor(requester), loadSchema(), loadBusinessCalendar()]);

  const names = new Map<number, string>();
  if (schema.success) for (const group of schema.data.groups) names.set(group.id, group.name);
  // Setores agrupados pelo principal (?area= pega o principal inteiro; ?setor=, um grupo exato).
  const sectors = buildSectorTree(team.groupIds.map((id) => ({ id, name: names.get(id) ?? `Setor #${id}` })));

  if (input.groupId !== undefined && !team.groupIds.includes(input.groupId)) return failure("forbidden_group", "Você não gerencia este setor.");
  const selection = normalizeSelection(sectors, { groupId: input.groupId, area: input.area });
  const selected = selectedGroupIds(sectors, selection) ?? team.groupIds;

  const now = new Date();
  const since = new Date(now.getTime() - input.days * DAY_MS);
  // A leitura em cache da equipe dá número, título, o que está aberto no setor (e, daí, o que falta registrar: sem
  // registro ou com registro desatualizado, abertos e encerrados nos últimos 90 dias) e o recorte das contas: só o que a
  // pessoa enxerga e não é de teste (statsScope). Sem essa leitura não dá para saber o que conta: a tela avisa.
  const snapshot = await loadManagerSnapshot(requester, { includeClosed: true });
  if (!snapshot.success) return failure("timers_unavailable", "Não foi possível ler os chamados do setor agora. Tente de novo em instantes.");
  const scope = statsScope(snapshot.data);

  let rows: TicketIntervalRow[];
  try {
    rows = countableRows(await listIntervalsByGroups(selected, since), scope.visibleIds, scope.testIds);
  } catch {
    console.warn("[colabora] banco dos cronometros indisponivel");
    return failure("timers_unavailable", "Os registros de tempo estão indisponíveis agora. Tente de novo em instantes.");
  }
  const aggregated = aggregateSectorTimers(rows, { now, calendar, basis: input.basis, since });

  const all = coverageCandidates([...snapshot.data.unassigned, ...snapshot.data.perMember.flat()].filter(scope.isCountable), selected, now);
  const unique = all.filter(isOpenTicket);
  let pending = 0;
  try {
    pending = (await pendingHistory(all)).length;
  } catch {
    console.warn("[colabora] nao leu quais chamados ja tem registro de tempo");
  }
  const byId = new Map(unique.map((ticket) => [ticket.id, ticket]));
  const members = new Map(team.members.map((member) => [member.id, member.name]));

  return {
    success: true,
    data: {
      sectors,
      selection,
      days: input.days,
      basis: input.basis,
      tickets: aggregated.tickets,
      steps: aggregated.steps,
      agents: aggregated.agents.map((agent) => ({ id: agent.agentId, name: members.get(agent.agentId) ?? `Pessoa #${agent.agentId}`, tickets: agent.tickets, workS: agent.workS })),
      slowest: aggregated.slowest.map((item) => {
        const ticket = byId.get(item.ticketId);
        return { ticketId: item.ticketId, number: ticket ? String(ticket.number) : null, title: ticket?.title ?? null, step: item.step, label: item.label, seconds: item.seconds };
      }),
      open: unique.length,
      unregistered: pending,
    },
  };
}
