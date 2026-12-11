import { redirect } from "next/navigation";
import { Suspense } from "react";
import { surfaceFor, type SurfaceKey } from "../../shared/routes";
import { BlockedNotice } from "../public/shared";
import { enterSurface } from "./context";
import { AgentDashboard } from "./dashboards/agent-dashboard";
import { CustomerDashboard } from "./dashboards/customer-dashboard";
import { ManagerDashboard } from "./dashboards/manager-dashboard";
import { PanelSkeleton } from "./dashboards/panel-skeleton";
import { ColaboraFrame } from "./frame";
import type { ViewQuery } from "./query";

// Início do Colabora: o dashboard do papel de quem entrou.
//   colaborador  → dashboard do colaborador (abrir chamado em destaque, meus chamados)
//   agente       → dashboard do agente, e o do colaborador (enxuto) abaixo
//   gestor/admin → dashboard do gestor, e o do colaborador (enxuto) abaixo
// Agentes e gestores também são colaboradores (têm a permissão de colaborador), então sempre podem abrir chamado.
export async function DashboardView({ surfaceKey, query }: { surfaceKey: SurfaceKey; query?: ViewQuery }) {
  const surface = surfaceFor(surfaceKey);
  const entered = await enterSurface(surface.home);
  if (!entered.ok) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={null} active="home" title="Colabora">
        <BlockedNotice title="Colabora" message={entered.message} />
      </ColaboraFrame>
    );
  }
  const { viewer } = entered;
  // O Diretor Geral recebe só o relatório dos setores: o Início dele é essa tela.
  if (viewer.isDirector || viewer.reportOnly) redirect(surface.report);
  const firstName = viewer.name.trim().split(/\s+/)[0] || "colaborador";

  return (
    <ColaboraFrame
      surfaceKey={surfaceKey}
      viewer={viewer}
      active="home"
      title={`Olá, ${firstName}`}
      subtitle={viewer.isSupervisor ? "Visão do gestor" : viewer.isStaff ? "Visão do atendimento" : "Como podemos ajudar hoje?"}
    >
      {/* Cada painel em seu Suspense: o do gestor faz várias buscas no Zammad e não deve segurar o resto. */}
      <div className="space-y-6">
        {viewer.isSupervisor ? (
          <>
            <Suspense fallback={<PanelSkeleton label="Gestão da equipe" />}>
              <ManagerDashboard surfaceKey={surfaceKey} viewer={viewer} query={query} />
            </Suspense>
            <Suspense fallback={<PanelSkeleton label="Meus chamados" kpis={0} rows={2} />}>
              <CustomerDashboard surfaceKey={surfaceKey} viewer={viewer} compact />
            </Suspense>
          </>
        ) : viewer.isStaff ? (
          <>
            <Suspense fallback={<PanelSkeleton label="Meu atendimento" />}>
              <AgentDashboard surfaceKey={surfaceKey} viewer={viewer} />
            </Suspense>
            <Suspense fallback={<PanelSkeleton label="Meus chamados" kpis={0} rows={2} />}>
              <CustomerDashboard surfaceKey={surfaceKey} viewer={viewer} compact />
            </Suspense>
          </>
        ) : (
          <CustomerDashboard surfaceKey={surfaceKey} viewer={viewer} />
        )}
      </div>
    </ColaboraFrame>
  );
}
