import "server-only";
import { cache } from "react";
import { getAppViewer, getTicket } from "../../index";
import { canConcludeFrom, openTasksWarning, withConcludeWarning } from "../../shared/conclude-warning";
import { loadPlanner } from "../../shared/planner-bridge";

type TicketResult = Awaited<ReturnType<typeof getTicket>>;

// Aviso "N tarefas abertas" ao concluir (plugin Planner, opcional): só quando a equipe pode concluir daqui. Só o
// número chega; sem o Planner, ou se ele falhar, o chamado aparece sem o aviso. Nunca bloqueia.
async function withPlannerWarning(result: TicketResult): Promise<TicketResult> {
  if (!result.success || !result.data.agent || !canConcludeFrom(result.data.agent)) return result;
  try {
    const planner = await loadPlanner();
    if (!planner?.countOpenTicketTasks) return result;
    const warning = openTasksWarning(await planner.countOpenTicketTasks(result.data.id));
    return { ...result, data: { ...result.data, agent: withConcludeWarning(result.data.agent, warning) } };
  } catch {
    return result;
  }
}

// A página do chamado e a barra contextual dela são renderizadas na MESMA requisição: com `cache` o chamado
// (e quem vê) é lido do Zammad uma vez só, e as duas regiões mostram o mesmo estado. A URL traz o NÚMERO do chamado.
export const loadTicketForView = cache(async (ticketNumber: string) => withPlannerWarning(await getTicket({ ticketNumber, asAgent: true })));
// Pelo id interno: só para o redirecionamento de links antigos (/chamado/id/:id) para a URL com o número.
export const loadTicketByIdForView = cache((ticketId: number) => getTicket({ ticketId, asAgent: true }));
export const loadViewerForView = cache(() => getAppViewer());
