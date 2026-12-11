import type { OperationResult } from "@venore/plugin-sdk";
import type { StaffRole } from "../../shared/access-rules";

// Quem está no app e com que papel: define as abas (agente: "Atribuídos"; gestor/admin: também "Fila" e
// "Equipe") e o que cada tela oferece. No "ver como", tudo isso é da pessoa vista; `viewingAs` diz quem é.
export type AppViewer = {
  role: StaffRole;
  /** Papel "Diretor Geral" no Zammad: só a aba Relatório dos setores (v1.27.0). */
  isDirector: boolean;
  /** Flag "Relatório Geral" (/admin/colabora/relatorios): vê a Visão da direção sem ser Diretor Geral (v1.42.0). */
  hasGeneralReport: boolean;
  /** Sem conta no Zammad: só a Visão da direção, sem abrir nem acompanhar chamados. */
  reportOnly: boolean;
  isStaff: boolean;
  isSupervisor: boolean;
  name: string;
  /** "Ver como" ligado: a pessoa vista (as telas são as dela). `acting` = "agir como" (escritas valem); senão só leitura. */
  viewingAs: { name: string; email: string; acting: boolean } | null;
  /** Plugin Planner ativo e a pessoa é da equipe (fora do "ver como"): aba Planner. Preenchido em views/context.ts. */
  hasPlanner?: boolean;
};
export type GetAppViewerResult = OperationResult<AppViewer>;
