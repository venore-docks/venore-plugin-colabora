import { notFound, redirect } from "next/navigation";
import { surfaceFor, type SurfaceKey } from "../shared/routes";
import { AssignedView } from "./views/assigned-view";
import { DashboardView } from "./views/dashboard-view";
import { DirectorReportView } from "./views/director-report-view";
import { MyTicketsView } from "./views/my-tickets-view";
import { NewTicketView } from "./views/new-ticket-view";
import { PlannerHomeView, PlannerPlanView } from "./views/planner-view";
import { normalizeQuery } from "./views/query";
import { QueueView } from "./views/queue-view";
import { SectorTimersPageView } from "./views/sector-timers-view";
import { TeamAgentView } from "./views/team-agent-view";
import { TeamView } from "./views/team-view";
import { loadTicketByIdForView } from "./views/ticket-data";
import { TicketView } from "./views/ticket-view";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// Componentes de página das duas superfícies, todos finos: só ligam os parâmetros da rota à "view" compartilhada
// (routes/views). Portal e app têm exatamente as mesmas telas; muda a moldura (frame) e a base do caminho.
// As telas de lista recebem `query` (?filtro=, ?setor=…) já normalizado (ver views/query.ts).
function entriesFor(surfaceKey: SurfaceKey) {
  return {
    Home: async ({ searchParams }: { searchParams: SearchParams }) => <DashboardView surfaceKey={surfaceKey} query={normalizeQuery(await searchParams)} />,
    Mine: async ({ searchParams }: { searchParams: SearchParams }) => <MyTicketsView surfaceKey={surfaceKey} query={normalizeQuery(await searchParams)} />,
    New: async ({ searchParams }: { searchParams: Promise<{ setor?: string }> }) => {
      const { setor } = await searchParams;
      return <NewTicketView surfaceKey={surfaceKey} setor={setor} />;
    },
    Assigned: async ({ searchParams }: { searchParams: SearchParams }) => <AssignedView surfaceKey={surfaceKey} query={normalizeQuery(await searchParams)} />,
    Queue: async ({ searchParams }: { searchParams: SearchParams }) => <QueueView surfaceKey={surfaceKey} query={normalizeQuery(await searchParams)} />,
    Team: async ({ searchParams }: { searchParams: SearchParams }) => <TeamView surfaceKey={surfaceKey} query={normalizeQuery(await searchParams)} />,
    Timers: async ({ searchParams }: { searchParams: SearchParams }) => <SectorTimersPageView surfaceKey={surfaceKey} query={normalizeQuery(await searchParams)} />,
    Report: async ({ searchParams }: { searchParams: SearchParams }) => <DirectorReportView surfaceKey={surfaceKey} query={normalizeQuery(await searchParams)} />,
    TeamAgent: async ({ params }: { params: Promise<{ agentId: string }> }) => {
      const { agentId } = await params;
      return <TeamAgentView surfaceKey={surfaceKey} agentId={Number(agentId)} />;
    },
    Ticket: async ({ params }: { params: Promise<{ ticketNumber: string }> }) => {
      const { ticketNumber } = await params;
      return <TicketView surfaceKey={surfaceKey} ticketNumber={ticketNumber} />;
    },
    // /chamado/id/:id (link por id interno: push, Planner, endereços antigos): redireciona para /chamado/:número.
    TicketById: async ({ params }: { params: Promise<{ ticketId: string }> }) => {
      const { ticketId } = await params;
      const id = Number(ticketId);
      const result = Number.isInteger(id) && id > 0 ? await loadTicketByIdForView(id) : null;
      if (result?.success) redirect(surfaceFor(surfaceKey).detail(result.data.number));
      notFound();
    },
    // Aba Planner (plugin Planner, opcional): sem ele, 404.
    Planner: async ({ searchParams }: { searchParams: SearchParams }) => <PlannerHomeView surfaceKey={surfaceKey} query={normalizeQuery(await searchParams)} />,
    PlannerPlan: async ({ params, searchParams }: { params: Promise<{ planId: string }>; searchParams: SearchParams }) => {
      const { planId } = await params;
      return <PlannerPlanView surfaceKey={surfaceKey} planId={planId} query={normalizeQuery(await searchParams)} />;
    },
  };
}

export const portalEntries = entriesFor("portal");
export const appEntries = entriesFor("app");
