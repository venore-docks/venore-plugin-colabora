import "server-only";
import { importActivePluginBarrel } from "@venore/plugin-sdk";

// O barrel do Planner para quem roda FORA de uma requisição de tela (webhook do Zammad, escrita agendada): sem o
// `cache` do React de planner-bridge.ts, que só vale dentro de um render. Só o que esses caminhos usam.
type PlannerEventsBarrel = {
  onTicketStateChange?: (input: { ticketId: number; change: "paused" | "closed"; actorEmail: string | null }) => Promise<number>;
};

export async function loadPlannerBarrel(): Promise<PlannerEventsBarrel | null> {
  try {
    return await importActivePluginBarrel<PlannerEventsBarrel>("planner");
  } catch {
    return null;
  }
}
