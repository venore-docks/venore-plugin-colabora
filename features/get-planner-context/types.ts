// Formato que o Planner (venore-plugin-planner, `TicketContext`) espera de `getPlannerTicketContext`. Os dois plugins
// não importam um do outro: o contrato é estrutural, pelo barrel. Mudar aqui = mudar lá.
export type PlannerTicketContext = {
  ticket: { id: number; number: string; title: string; group: string };
  people: { email: string; name: string }[];
};
