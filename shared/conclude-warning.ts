import type { AgentControls } from "../contracts/types";

// Aviso (sem bloqueio) ao concluir um chamado que ainda tem tarefas abertas no Planner. Puro: a contagem vem do plugin
// Planner (opcional) e entra nos dois caminhos do "Concluir" da equipe: o botão do fluxo e a opção do diálogo da
// resposta. A equipe não tem "Finalizar": o Finalizado vem do "Aprovar" do solicitante ou do agendador do Zammad.

export function openTasksWarning(open: number): string | null {
  if (!Number.isInteger(open) || open <= 0) return null;
  return open === 1 ? "Há 1 tarefa aberta no Planner para este chamado. Você pode concluir mesmo assim." : `Há ${open} tarefas abertas no Planner para este chamado. Você pode concluir mesmo assim.`;
}

/** Os controles com o aviso nos pontos em que a equipe conclui. Sem aviso, devolve os mesmos controles. */
export function withConcludeWarning(agent: AgentControls, warning: string | null): AgentControls {
  if (!warning) return agent;
  return {
    ...agent,
    flowActions: agent.flowActions.map((action) => (action.target === "concluido" ? { ...action, warning } : action)),
    replyChoice: agent.replyChoice?.conclude ? { ...agent.replyChoice, concludeWarning: warning } : agent.replyChoice,
  };
}

/** A equipe pode concluir daqui (botão do fluxo ou opção da resposta)? Só então vale contar as tarefas. */
export function canConcludeFrom(agent: AgentControls): boolean {
  return agent.flowActions.some((action) => action.target === "concluido") || Boolean(agent.replyChoice?.conclude);
}
