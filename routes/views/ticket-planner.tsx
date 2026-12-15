import { getPlannerTicketContextHandler } from "../../features/get-planner-context/handler";
import { loadPlanner, plannerLinksFor } from "../../shared/planner-bridge";
import { surfaceFor, type SurfaceKey } from "../../shared/routes";

// Bloco "Planner" do chamado (plugin Planner, opcional), na seção "Divisão do trabalho" da coluna do chamado
// (ticket-view.tsx, v1.48.0; nunca na barra contextual, senão sairia duas vezes no portal). Só a equipe do chamado:
// o contexto (chamado + equipe do setor) sai daqui, depois da mesma checagem da tela do chamado, e o Planner confia
// nele. Sem o Planner ativo, ou sem acesso de equipe, nada aparece.
export async function TicketPlanner({ ticketId, surfaceKey }: { ticketId: number; surfaceKey: SurfaceKey }) {
  const planner = await loadPlanner();
  if (!planner) return null;
  const context = await getPlannerTicketContextHandler(ticketId);
  if (!context) return null;
  const links = plannerLinksFor(surfaceFor(surfaceKey));
  return (
    <>
      <planner.TicketPlannerSection context={context} links={links} />
      {/* Tarefas de OUTROS planners ligadas a este chamado. O Planner só lista os que quem vê pode abrir. */}
      {planner.TicketPlannedIn && <planner.TicketPlannedIn ticketId={ticketId} links={links} />}
    </>
  );
}
