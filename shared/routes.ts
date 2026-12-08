// Caminhos das duas superfícies do Colabora. Puro: usado por servidor e cliente.
//   portal  páginas dentro da casca do Venore Docks, em /colabora…
//   app     PWA própria, SEM a casca, em /ext/colabora/app… (o dispatcher /ext do core serve a área `standalone`).
// As duas têm as MESMAS telas e o mesmo desenho de caminhos; só muda a base e a moldura (frame). Por isso as
// páginas são "views" compartilhadas (routes/views) que recebem a chave da superfície.
export const PORTAL_BASE = "/colabora";
export const APP_BASE = "/ext/colabora/app";

// Caminhos antigos (antes do Colabora): só redirecionam para os novos (routes/legacy.tsx).
export const LEGACY_PORTAL_BASE = "/chamados";
export const LEGACY_APP_BASE = "/ext/zammad/app";

export type SurfaceKey = "portal" | "app";

export type Surface = {
  key: SurfaceKey;
  /** Início: o dashboard do papel da pessoa. */
  home: string;
  /** Meus chamados (os que a pessoa abriu). */
  mine: string;
  newTicket: string;
  /** Atribuídos a mim (agente, gestor, admin). */
  assigned: string;
  /** Fila: chamados sem responsável (gestor, admin). */
  queue: string;
  /** Equipe: agentes e carga (gestor, admin). */
  team: string;
  /** Relatório dos setores (Diretor Geral). */
  report: string;
  /** Chamados de um agente da equipe (gestor, admin). */
  teamAgent: (agentId: number) => string;
  /** Tempo por etapa do setor (gestor, admin). */
  timers: string;
  /** A conversa de um chamado, pelo NÚMERO do chamado (o #37117 que a pessoa vê), não pelo id interno do Zammad. */
  detail: (ticketNumber: string | number) => string;
  /** Mesmo chamado pelo id interno: só redireciona para `detail` (links antigos, push, Planner). */
  detailById: (ticketId: number) => string;
  /** Aba Planner (plugin Planner, opcional): a área e um planner. */
  planner: string;
  plannerPlan: (planId: string) => string;
};

function makeSurface(key: SurfaceKey, base: string): Surface {
  return {
    key,
    home: base,
    mine: `${base}/meus`,
    newTicket: `${base}/novo`,
    assigned: `${base}/atribuidos`,
    queue: `${base}/fila`,
    team: `${base}/equipe`,
    report: `${base}/relatorio`,
    teamAgent: (agentId) => `${base}/equipe/${agentId}`,
    timers: `${base}/tempos`,
    detail: (ticketNumber) => `${base}/chamado/${encodeURIComponent(String(ticketNumber))}`,
    detailById: (ticketId) => `${base}/chamado/id/${ticketId}`,
    planner: `${base}/planner`,
    plannerPlan: (planId) => `${base}/planner/${planId}`,
  };
}

/** Base do link de um chamado POR ID no portal: o Planner monta `${base}/${id}` e a rota redireciona para o número. */
export const PORTAL_TICKET_BASE = `${PORTAL_BASE}/chamado/id`;

export const PORTAL_SURFACE: Surface = makeSurface("portal", PORTAL_BASE);
export const APP_SURFACE: Surface = makeSurface("app", APP_BASE);

export function surfaceFor(key: SurfaceKey): Surface {
  return key === "app" ? APP_SURFACE : PORTAL_SURFACE;
}
