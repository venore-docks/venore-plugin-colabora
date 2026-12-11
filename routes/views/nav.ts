import { BarChart3, Home, Inbox, Layers, ListChecks, MessagesSquare, PlusCircle, Users, type LucideIcon } from "lucide-react";
import type { Surface } from "../../shared/routes";

// Navegação do Colabora, igual nas duas superfícies (pílulas no portal, abas embaixo no app). Quem vê o quê:
//   todos        Início · Meus chamados · Abrir chamado
//   agente       + Atribuídos a mim (só o que lhe foi atribuído)
//   gestor/admin + Fila (sem responsável) · Equipe (agentes e carga)
//   equipe       + Planner, quando o plugin Planner está ativo (`hasPlanner`, preenchido em views/context.ts)
export type NavKey = "report" | "home" | "assigned" | "queue" | "team" | "planner" | "mine" | "new";

export type Who = { isStaff: boolean; isSupervisor: boolean; hasPlanner?: boolean; isDirector?: boolean; hasGeneralReport?: boolean; reportOnly?: boolean };

type Audience = "all" | "staff" | "supervisor" | "director";

type NavDef = {
  key: NavKey;
  label: string;
  /** Rótulo curto (cabe numa aba do celular). */
  shortLabel: string;
  icon: LucideIcon;
  audience: Audience;
  hrefOf: (surface: Surface) => string;
};

const DEFS: NavDef[] = [
  { key: "report", label: "Relatório", shortLabel: "Relatório", icon: BarChart3, audience: "director", hrefOf: (s) => s.report },
  { key: "home", label: "Início", shortLabel: "Início", icon: Home, audience: "all", hrefOf: (s) => s.home },
  { key: "queue", label: "Fila", shortLabel: "Fila", icon: Layers, audience: "supervisor", hrefOf: (s) => s.queue },
  { key: "team", label: "Equipe", shortLabel: "Equipe", icon: Users, audience: "supervisor", hrefOf: (s) => s.team },
  { key: "assigned", label: "Atribuídos a mim", shortLabel: "Atribuídos", icon: Inbox, audience: "staff", hrefOf: (s) => s.assigned },
  { key: "planner", label: "Planner", shortLabel: "Planner", icon: ListChecks, audience: "staff", hrefOf: (s) => s.planner },
  { key: "mine", label: "Meus chamados", shortLabel: "Chamados", icon: MessagesSquare, audience: "all", hrefOf: (s) => s.mine },
  { key: "new", label: "Abrir chamado", shortLabel: "Novo", icon: PlusCircle, audience: "all", hrefOf: (s) => s.newTicket },
];

export type NavItem = { key: NavKey; label: string; shortLabel: string; icon: LucideIcon; href: string };

function visibleTo(def: NavDef, who: Who): boolean {
  if (def.key === "planner" && !who.hasPlanner) return false;
  // Quem tem só a flag Relatório Geral e nenhuma conta no Zammad: só o relatório.
  if (who.reportOnly) return def.key === "report";
  // Flag Relatório Geral com conta: acrescenta o relatório ao que a pessoa já tem pelo papel.
  if (who.hasGeneralReport && !who.isDirector && def.key === "report") return true;
  // O Diretor Geral só tem o relatório (e, como colaborador, abrir e acompanhar os próprios chamados).
  if (who.isDirector) return def.key === "report" || def.key === "mine" || def.key === "new";
  if (def.audience === "director") return false;
  return def.audience === "all" || (def.audience === "staff" && who.isStaff) || (def.audience === "supervisor" && who.isSupervisor);
}

export function navItemsFor(surface: Surface, who: Who): NavItem[] {
  return DEFS.filter((def) => visibleTo(def, who))
    // No celular cabem ~5 abas: o gestor acessa "Meus chamados" pelo dashboard. Com o Planner, "Novo" também sai da
    // barra do gestor (abrir chamado segue pelo atalho do app instalado e pelo portal).
    .filter((def) => !(surface.key === "app" && who.isSupervisor && def.key === "mine"))
    .filter((def) => !(surface.key === "app" && who.isSupervisor && who.hasPlanner && def.key === "new"))
    .map(({ key, label, shortLabel, icon, hrefOf }) => ({ key, label, shortLabel, icon, href: hrefOf(surface) }));
}
