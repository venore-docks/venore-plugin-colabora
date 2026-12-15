// O que o Planner (venore-plugin-fem-planner, `TicketInfo`) recebe sobre um chamado que QUEM ESTÁ VENDO pode abrir no
// Colabora. Os dois plugins não importam um do outro: o contrato é estrutural, pelo barrel. Mudar aqui = mudar lá.
export type PlannerTicketInfo = {
  id: number;
  number: string;
  title: string;
  group: string;
  /** Estado no fluxo: nome para a tela, passo do fluxo (ex.: "em_pausa"; null fora do fluxo) e se encerra o chamado. */
  state: { label: string; step: string | null; closed: boolean };
  /** Responsável pelo chamado; null = sem responsável (na fila). */
  owner: { email: string; name: string } | null;
  /** `prazo_entrega` como dia (AAAA-MM-DD, fuso de São Paulo); null = sem prazo. */
  deadline: string | null;
  /** Como a pessoa vê o chamado: pela equipe ("agent") ou como solicitante ("customer"). */
  mode: "agent" | "customer";
};
