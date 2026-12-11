import Link from "../public/nav-link";
import { notFound } from "next/navigation";
import { Button } from "@venore/plugin-sdk/ui";
import { loadPlanner, plannerLinksFor } from "../../shared/planner-bridge";
import { surfaceFor, type SurfaceKey } from "../../shared/routes";
import { BlockedNotice } from "../public/shared";
import { enterSurface } from "./context";
import { ColaboraFrame } from "./frame";
import type { ViewQuery } from "./query";

// Aba Planner: as telas do plugin Planner (dependência opcional) na moldura do Colabora, nas duas superfícies. O
// conteúdo é todo do Planner (barrel); aqui só a moldura, os endereços e quem entra (a equipe). Sem o Planner ativo,
// 404, como qualquer rota que não existe.

export async function PlannerHomeView({ surfaceKey, query }: { surfaceKey: SurfaceKey; query?: ViewQuery }) {
  const surface = surfaceFor(surfaceKey);
  const planner = await loadPlanner();
  if (!planner) notFound();
  const entered = await enterSurface(surface.planner);
  if (!entered.ok) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={null} active="planner" title="Planner">
        <BlockedNotice title="Planner" message={entered.message} />
      </ColaboraFrame>
    );
  }
  const { viewer } = entered;
  if (!viewer.hasPlanner) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={viewer} active="home" title="Planner">
        <BlockedNotice title="Planner" message="O Planner do Colabora é da equipe de atendimento." />
      </ColaboraFrame>
    );
  }
  const links = plannerLinksFor(surface);
  return (
    <ColaboraFrame
      surfaceKey={surfaceKey}
      viewer={viewer}
      active="planner"
      title="Planner"
      subtitle="Planejamentos da equipe, dentro e fora de chamados."
      actions={<planner.NewPlanButton planBase={links.planBase} />}
    >
      {surfaceKey === "app" && (
        <div className="flex justify-end">
          <planner.NewPlanButton planBase={links.planBase} />
        </div>
      )}
      <planner.PlannerHome links={links} filter={planner.parsePlannerFilter(query?.filtro)} />
    </ColaboraFrame>
  );
}

export async function PlannerPlanView({ surfaceKey, planId, query }: { surfaceKey: SurfaceKey; planId: string; query?: ViewQuery }) {
  const surface = surfaceFor(surfaceKey);
  const planner = await loadPlanner();
  if (!planner) notFound();
  const entered = await enterSurface(surface.plannerPlan(planId));
  if (!entered.ok) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={null} active={null} title="Planner" backHref={surface.planner}>
        <BlockedNotice title="Planner" message={entered.message} />
      </ColaboraFrame>
    );
  }
  const { viewer } = entered;
  const links = plannerLinksFor(surface);
  const result = viewer.hasPlanner ? await planner.getPlannerPlan(planId) : null;
  if (!result || !result.success) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={viewer} active="planner" title="Planner" backHref={surface.planner} backLabel="Voltar ao Planner">
        <BlockedNotice title="Planner" message={result && !result.success ? result.error.message : "O Planner do Colabora é da equipe de atendimento."} />
      </ColaboraFrame>
    );
  }
  const plan = result.data;
  const ticket = plan.ticket;
  const subtitle = ticket ? `Ligado ao chamado #${ticket.number}${ticket.group ? ` · ${ticket.group}` : ""}` : `Criado por ${plan.createdBy.name}`;
  return (
    <ColaboraFrame
      surfaceKey={surfaceKey}
      viewer={viewer}
      // Telas de detalhe ficam sem aba ativa no app (a barra some), como o chamado; no portal a aba Planner segue marcada.
      active={surfaceKey === "app" ? null : "planner"}
      title={plan.title}
      subtitle={subtitle}
      backHref={surface.planner}
      backLabel="Voltar ao Planner"
      actions={
        ticket ? (
          <Button asChild variant="outline" size="sm">
            <Link href={surface.detail(ticket.number)}>Abrir chamado</Link>
          </Button>
        ) : null
      }
    >
      {surfaceKey === "app" && ticket && (
        <Link href={surface.detail(ticket.number)} className="inline-flex text-sm font-medium text-primary hover:underline">
          Abrir o chamado #{ticket.number}
        </Link>
      )}
      <planner.PlanBoard plan={plan} links={links} view={planner.parsePlanView(query?.visao)} />
    </ColaboraFrame>
  );
}
