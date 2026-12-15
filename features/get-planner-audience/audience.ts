// Puro (audience.test.ts).

export type PlannerTicketAudience = { owner: string | null; requester: string | null; managers: string[] };

function clean(email: string | null | undefined): string | null {
  const value = email?.trim().toLowerCase();
  return value ? value : null;
}

export function audienceOf(owner: string | null | undefined, requester: string | null | undefined, managers: (string | null | undefined)[]): PlannerTicketAudience {
  return { owner: clean(owner), requester: clean(requester), managers: [...new Set(managers.map(clean).filter((email): email is string => email !== null))] };
}

/** Passo do fluxo → mudança que interessa ao Planner (pausa e finalização). */
export function plannerStateChange(previousStep: string | null, step: string | null): "paused" | "closed" | null {
  if (step === previousStep) return null;
  if (step === "em_pausa") return "paused";
  if (step === "finalizado") return "closed";
  return null;
}
