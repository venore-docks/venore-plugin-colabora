import "server-only";
import { cache } from "react";
import type { ReactNode } from "react";
import { importActivePluginBarrel, type OperationResult } from "@venore/plugin-sdk";
import type { Surface } from "./routes";
import type { PlannerTicketContext } from "../features/get-planner-context/types";

// Plugin Planner (venore-plugin-planner): dependência OPCIONAL (manifest.ts). O barrel dele só é carregado quando está
// instalado e ativo; sem ele, null e a aba/seção somem. Os tipos abaixo são o contrato ESTRUTURAL com o `index.ts` do
// Planner (os dois plugins não importam um do outro). Mudar lá = mudar aqui.

export type PlannerLinks = { home: string; planBase: string; ticketBase: string | null };

/** O que o Colabora lê de um planner (o objeto inteiro volta para `PlanBoard`). */
export type PlannerPlan = {
  title: string;
  ticket: { id: number; number: string; group: string } | null;
  createdBy: { name: string };
};

/** O plano de atendimento como o Planner o entrega (o Colabora só lê os totais). */
export type PlannerRequesterPlan = { done: number; total: number };

type PlannerBarrel = {
  PlannerHome: (props: { links: PlannerLinks; filter: string }) => Promise<ReactNode>;
  parsePlannerFilter: (value: string | undefined) => string;
  NewPlanButton: (props: { planBase: string }) => ReactNode;
  getPlannerPlan: (planId: string) => Promise<OperationResult<PlannerPlan>>;
  PlanBoard: (props: { plan: PlannerPlan; links: PlannerLinks; view: string }) => ReactNode;
  parsePlanView: (value: string | undefined) => string;
  TicketPlannerSection: (props: { context: PlannerTicketContext; links: PlannerLinks }) => Promise<ReactNode>;
  /**
   * "Plano de atendimento" do solicitante (só leitura). O objeto volta inteiro para `RequesterPlanView`; null = nada
   * a mostrar (sem planner, "Mostrar ao solicitante" desligado ou sem acesso). Ausentes num Planner anterior à v0.4.
   */
  getRequesterPlan?: (ticketId: number) => Promise<PlannerRequesterPlan | null>;
  RequesterPlanView?: (props: { plan: PlannerRequesterPlan }) => ReactNode;
  /** Chamado pausado ou finalizado: o Planner avisa quem tem tarefa aberta dele. Ausente num Planner anterior à v0.4. */
  onTicketStateChange?: (input: { ticketId: number; change: "paused" | "closed"; actorEmail: string | null }) => Promise<number>;
  /** Tarefas não concluídas ligadas ao chamado (aviso ao concluir). Ausente num Planner anterior à v0.4. */
  countOpenTicketTasks?: (ticketId: number) => Promise<number>;
  /** "Planejado em": planners com tarefa ligada ao chamado. Ausente num Planner anterior à v0.4. */
  TicketPlannedIn?: (props: { ticketId: number; links: PlannerLinks }) => Promise<ReactNode>;
};

export const loadPlanner = cache(() => importActivePluginBarrel<PlannerBarrel>("planner"));

/** Endereços do Planner dentro desta superfície do Colabora (portal ou app). */
export function plannerLinksFor(surface: Surface): PlannerLinks {
  // O Planner só tem o id interno: `${home}/chamado/id/${id}` redireciona para a URL com o número do chamado.
  return { home: surface.planner, planBase: surface.planner, ticketBase: `${surface.home}/chamado/id` };
}
