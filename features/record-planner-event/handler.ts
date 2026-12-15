import "server-only";
import { isPluginActive } from "@venore/plugin-sdk";
import { getCurrentUser } from "@venore/plugin-sdk/auth";
import { addPluginNote } from "../../shared/ticket-store";
import { cleanPlannerEvent } from "./validation";

// Exposto no barrel para o Planner: grava um evento dele no Histórico do chamado (planner criado, tarefa ligada ou
// desligada, tarefa concluída, "mostrar ao solicitante" ligado ou desligado). Chamada servidor → servidor, feita pelo
// Planner DEPOIS de autorizar a ação nas regras dele; aqui só se exige alguém logado (quem conclui a própria tarefa pode
// não ter acesso ao chamado, e o registro não devolve nada a ela). O texto fica só no Colabora, nada vai ao Zammad, e
// quem lê o Histórico é a equipe do chamado. Nunca lança: registrar é acessório e não pode derrubar a ação do Planner.
export async function recordPlannerEventHandler(input: { ticketId: number; text: string }): Promise<boolean> {
  try {
    const event = cleanPlannerEvent(input);
    if (!event) return false;
    if (!(await isPluginActive("colabora"))) return false;
    const user = await getCurrentUser();
    if (!user.success || !user.data) return false;
    await addPluginNote({ ticketId: event.ticketId, kind: "planner", note: event.text, actorId: user.data.id, actorName: user.data.name?.trim() || user.data.email });
    return true;
  } catch {
    console.warn(`[colabora] evento do planner nao registrado (chamado ${String(input?.ticketId)})`);
    return false;
  }
}
