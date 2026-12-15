import type { ReactNode } from "react";
import { loadPlanner } from "../../shared/planner-bridge";

// "Plano de atendimento" na tela do SOLICITANTE (plugin Planner, opcional): as tarefas em que a equipe dividiu o
// atendimento, só leitura. Aparece só se um gestor do planner ligou "Mostrar ao solicitante"; o Planner decide o que
// vai (sem tarefas ocultas nem de outros chamados) e confere de novo o acesso de quem vê ao chamado. Sem nada a
// mostrar, a seção inteira some. `heading` recebe o resumo do progresso e devolve o título da seção.
export async function TicketRequesterPlan({ ticketId, heading }: { ticketId: number; heading: (note: string) => ReactNode }) {
  const planner = await loadPlanner();
  if (!planner?.getRequesterPlan || !planner.RequesterPlanView) return null;
  const plan = await planner.getRequesterPlan(ticketId);
  if (!plan) return null;
  const note = plan.total === 0 ? "" : `${plan.done} de ${plan.total}`;
  return (
    <section aria-labelledby="secao-plano" className="space-y-3">
      {heading(note)}
      <planner.RequesterPlanView plan={plan} />
    </section>
  );
}
