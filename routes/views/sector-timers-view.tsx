import Link from "next/link";
import { Timer } from "lucide-react";
import { EmptyState, cn } from "@venore/plugin-sdk/ui";
import { getSectorTimers } from "../../index";
import { hrefWith, parseSectorFilter } from "../../shared/manager-stats";
import { surfaceFor, type SurfaceKey } from "../../shared/routes";
import type { TimeBasis } from "../../shared/sector-timers";
import { formatDuration } from "../../shared/stage-timers";
import { BlockedNotice, LIST_CLASS } from "../public/shared";
import { TicketNumber } from "../public/ticket-number";
import { LinkPending } from "../public/link-pending";
import { enterSurface } from "./context";
import { ColaboraFrame } from "./frame";
import type { ViewQuery } from "./query";
import { SyncTimersButton } from "./sync-timers-button";
import { SectorFilter } from "./sector-filter";
import { sectorFilterLinks } from "./sector-filter-links";
import { parseArea, type SectorSelection } from "../../shared/sector-tree";

const DAYS = [7, 30, 90] as const;
type Days = (typeof DAYS)[number];

function parseDays(value: string | undefined): Days {
  const days = Number(value);
  return (DAYS as readonly number[]).includes(days) ? (days as Days) : 30;
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        "inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        active ? "border-foreground/30 bg-muted font-medium text-foreground" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {children}
      <LinkPending />
    </Link>
  );
}

// Tempo por etapa do SETOR (gestor/admin), a partir dos intervalos registrados no banco do Colabora. Útil (calendário
// do Zammad) por padrão; corrido (relógio) à escolha. Filtros na URL: ?setor=<grupo> ou ?area=<setor principal>,
// &dias=7|30|90&tempo=uteis|corrido.
export async function SectorTimersPageView({ surfaceKey, query }: { surfaceKey: SurfaceKey; query?: ViewQuery }) {
  const surface = surfaceFor(surfaceKey);
  const entered = await enterSurface(surface.timers);
  if (!entered.ok) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={null} active="team" title="Tempos do setor">
        <BlockedNotice title="Tempos do setor" message={entered.message} />
      </ColaboraFrame>
    );
  }
  const { viewer } = entered;
  if (!viewer.isSupervisor) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={viewer} active="home" title="Tempos do setor">
        <BlockedNotice title="Área do gestor" message="Só o gestor vê os tempos do setor." />
      </ColaboraFrame>
    );
  }

  const groupId = parseSectorFilter(query?.setor);
  const area = parseArea(query?.area);
  const days = parseDays(query?.dias);
  const basis: TimeBasis = query?.tempo === "corrido" ? "corrido" : "uteis";
  const result = await getSectorTimers({ groupId, area, days, basis });
  const current: SectorSelection = result.success ? result.data.selection : {};
  const link = (params: { selection?: SectorSelection; dias?: number; tempo?: string }) => {
    const chosen = params.selection ?? current;
    return hrefWith(surface.timers, { setor: chosen.groupId, area: chosen.area, dias: params.dias ?? days, tempo: params.tempo ?? basis });
  };

  return (
    <ColaboraFrame surfaceKey={surfaceKey} viewer={viewer} active="team" title="Tempos do setor" subtitle="Quanto tempo os chamados ficam em cada etapa, do histórico registrado." backHref={surface.team} backLabel="Voltar à equipe">
      {!result.success ? (
        <BlockedNotice title="Tempos do setor" message={result.error.message} />
      ) : (
        (() => {
          const data = result.data;
          const maxStep = Math.max(1, ...data.steps.map((step) => step.averageS));
          const unit = basis === "uteis" ? "úteis" : "corridos";
          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                {(data.sectors.length > 1 || data.sectors.some((node) => node.children.length > 0)) &&
                  (() => {
                    const links = sectorFilterLinks(data.sectors, data.selection, (selection) => link({ selection }));
                    return <SectorFilter all={links.all} areas={links.areas} sub={links.sub} />;
                  })()}
                <nav aria-label="Período" className="flex flex-wrap gap-2">
                  {DAYS.map((option) => (
                    <Chip key={option} href={link({ dias: option })} active={option === days}>
                      {option} dias
                    </Chip>
                  ))}
                </nav>
                <nav aria-label="Tipo de tempo" className="flex flex-wrap gap-2">
                  <Chip href={link({ tempo: "uteis" })} active={basis === "uteis"}>
                    Horas úteis
                  </Chip>
                  <Chip href={link({ tempo: "corrido" })} active={basis === "corrido"}>
                    Tempo corrido
                  </Chip>
                </nav>
              </div>

              <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted-foreground" aria-live="polite">
                  <strong className="font-semibold text-foreground">{data.tickets}</strong> {data.tickets === 1 ? "chamado com tempo registrado" : "chamados com tempo registrado"} nos últimos {days} dias
                  {" · "}
                  {data.open} {data.open === 1 ? "aberto" : "abertos"}
                  {data.unregistered > 0 ? ` · ${data.unregistered} com registro a atualizar` : ""}.
                </p>
                <SyncTimersButton groupId={data.selection.groupId} pending={data.unregistered} />
              </div>

              {data.steps.length === 0 ? (
                <EmptyState
                  icon={<Timer className="size-6" />}
                  title="Nada registrado ainda"
                  description="Os tempos aparecem conforme os chamados são registrados. Use o botão acima para registrar o histórico dos chamados abertos do setor."
                />
              ) : (
                <>
                  <section aria-labelledby="timers-steps" className="space-y-2">
                    <h2 id="timers-steps" className="text-sm font-semibold text-foreground">
                      Tempo por etapa <span className="font-normal text-muted-foreground">(horas {unit}, por chamado)</span>
                    </h2>
                    <ul className={LIST_CLASS}>
                      {data.steps.map((step) => (
                        <li key={step.step} className="space-y-2 px-4 py-3">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="text-sm font-medium text-foreground">{step.label}</span>
                            <span className="text-sm font-semibold text-foreground tabular-nums">média {formatDuration(step.averageS)}</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, Math.round((step.averageS / maxStep) * 100))}%` }} />
                          </div>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {step.tickets} {step.tickets === 1 ? "chamado" : "chamados"} · maior {formatDuration(step.maxS)} · total {formatDuration(step.totalS)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </section>

                  {data.slowest.length > 0 && (
                    <section aria-labelledby="timers-slowest" className="space-y-2">
                      <h2 id="timers-slowest" className="text-sm font-semibold text-foreground">
                        Há mais tempo na etapa atual
                      </h2>
                      <ul className={LIST_CLASS}>
                        {data.slowest.map((item) => (
                          <li key={item.ticketId}>
                            <Link
                              href={item.number ? surface.detail(item.number) : surface.detailById(item.ticketId)}
                              className="flex items-baseline justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                            >
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-medium text-foreground">{item.title ?? `Chamado ${item.ticketId}`}</span>
                                <span className="flex items-baseline gap-1.5 text-xs text-muted-foreground">
                                  {item.number && <TicketNumber number={item.number} />}
                                  <span>{item.label}</span>
                                </span>
                              </span>
                              <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">{formatDuration(item.seconds)}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {data.agents.length > 0 && (
                    <section aria-labelledby="timers-agents" className="space-y-2">
                      <h2 id="timers-agents" className="text-sm font-semibold text-foreground">
                        Trabalho por responsável <span className="font-normal text-muted-foreground">(tempo em Em andamento)</span>
                      </h2>
                      <ul className={LIST_CLASS}>
                        {data.agents.map((agent) => (
                          <li key={agent.id}>
                            <Link
                              href={surface.teamAgent(agent.id)}
                              className="flex items-baseline justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                            >
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-medium text-foreground">{agent.name}</span>
                                <span className="block text-xs text-muted-foreground">
                                  {agent.tickets} {agent.tickets === 1 ? "chamado" : "chamados"}
                                </span>
                              </span>
                              <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">{formatDuration(agent.workS)}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </>
              )}
            </div>
          );
        })()
      )}
    </ColaboraFrame>
  );
}
