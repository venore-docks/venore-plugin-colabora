import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { EmptyState, cn } from "@venore/plugin-sdk/ui";
import { getDirectorReport } from "../../index";
import { hrefWith } from "../../shared/manager-stats";
import { PERIODS, parseBasis, parsePeriod } from "../../shared/manager-insights";
import { surfaceFor, type SurfaceKey } from "../../shared/routes";
import { parseArea } from "../../shared/sector-tree";
import { formatDuration } from "../../shared/stage-timers";
import type { SectorReportRow } from "../../shared/sector-report";
import { BlockedNotice, LIST_CLASS } from "../public/shared";
import { LinkPending } from "../public/link-pending";
import { enterSurface } from "./context";
import { ColaboraFrame } from "./frame";
import type { ViewQuery } from "./query";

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

function Stat({ label, value, alert }: { label: string; value: string | number; alert?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      {/* Cor só no que pede ação: prazo vencido. */}
      <dd className={cn("text-base font-semibold tabular-nums", alert ? "text-destructive" : "text-foreground")}>{value}</dd>
    </div>
  );
}

function Stats({ row, unit }: { row: SectorReportRow; unit: string }) {
  return (
    <dl className="grid grid-cols-3 gap-x-4 gap-y-3 sm:grid-cols-6">
      <Stat label="Em aberto" value={row.open} />
      <Stat label="Prazo vencido" value={row.overdue} alert={row.overdue > 0} />
      <Stat label="Sem responsável" value={row.unassigned} />
      <Stat label="Entraram" value={row.entered} />
      <Stat label="Finalizados" value={row.finished} />
      <Stat label={`Tempo até finalizar (${unit})`} value={row.leadTimeS === null ? "—" : formatDuration(row.leadTimeS)} />
    </dl>
  );
}

// Relatório dos setores (só o Diretor Geral): números por setor, sem nenhum chamado individual. Filtros na URL:
// ?area=<setor principal> abre os subsetores, &periodo=7|30|90&tempo=uteis|corrido.
export async function DirectorReportView({ surfaceKey, query }: { surfaceKey: SurfaceKey; query?: ViewQuery }) {
  const surface = surfaceFor(surfaceKey);
  const entered = await enterSurface(surface.report);
  if (!entered.ok) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={null} active="report" title="Relatório dos setores">
        <BlockedNotice title="Relatório dos setores" message={entered.message} />
      </ColaboraFrame>
    );
  }
  const { viewer } = entered;
  if (!viewer.isDirector) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={viewer} active="home" title="Relatório dos setores">
        <BlockedNotice title="Área do Diretor Geral" message="O relatório dos setores é do Diretor Geral." />
      </ColaboraFrame>
    );
  }

  const area = parseArea(query?.area);
  const days = parsePeriod(query?.periodo);
  const basis = parseBasis(query?.tempo);
  const result = await getDirectorReport({ area, days, basis });
  const link = (params: { area?: string | null; periodo?: number; tempo?: string }) =>
    hrefWith(surface.report, { area: params.area === null ? undefined : (params.area ?? area), periodo: params.periodo ?? days, tempo: params.tempo ?? basis });

  return (
    <ColaboraFrame
      surfaceKey={surfaceKey}
      viewer={viewer}
      active="report"
      title="Relatório dos setores"
      subtitle="Como cada setor está: em aberto, prazos, entradas e finalizações."
      backHref={result.success && result.data.area ? link({ area: null }) : undefined}
      backLabel="Todos os setores"
    >
      {!result.success ? (
        <BlockedNotice title="Relatório dos setores" message={result.error.message} />
      ) : (
        (() => {
          const data = result.data;
          const unit = basis === "uteis" ? "horas úteis" : "tempo corrido";
          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <nav aria-label="Período" className="flex flex-wrap gap-2">
                  {PERIODS.map((option) => (
                    <Chip key={option} href={link({ periodo: option })} active={option === days}>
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

              <section aria-labelledby="report-total" className="space-y-3 rounded-lg border bg-card p-4">
                <h2 id="report-total" className="text-sm font-semibold text-foreground">
                  {data.area ? data.area.label : "Todos os setores"} <span className="font-normal text-muted-foreground">(últimos {days} dias)</span>
                </h2>
                <Stats row={data.total} unit={unit} />
              </section>

              {data.truncatedSectors.length > 0 && (
                <p className="text-sm text-muted-foreground" role="note">
                  Em {data.truncatedSectors.join(", ")} a leitura chegou ao limite de chamados e considera os mais recentes: os números podem estar abaixo do real.
                </p>
              )}

              {data.rows.length === 0 ? (
                <EmptyState icon={<BarChart3 className="size-6" />} title="Nenhum setor para mostrar" description="O papel Diretor Geral precisa de acesso de leitura aos setores no Zammad." />
              ) : (
                <section aria-labelledby="report-rows" className="space-y-2">
                  <h2 id="report-rows" className="text-sm font-semibold text-foreground">
                    {data.area ? "Subsetores" : "Por setor"} <span className="font-normal text-muted-foreground">(mais atenção primeiro)</span>
                  </h2>
                  <ul className={LIST_CLASS}>
                    {data.rows.map((row) => {
                      const opens = !data.area && row.groupIds.length > 1;
                      return (
                        <li key={row.key} className="space-y-3 px-4 py-3">
                          {opens ? (
                            <Link href={link({ area: row.key })} className="inline-flex items-center gap-2 text-sm font-medium text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                              {row.label}
                              <span className="text-xs font-normal text-muted-foreground">ver subsetores</span>
                              <LinkPending />
                            </Link>
                          ) : (
                            <p className="text-sm font-medium text-foreground">{row.label}</p>
                          )}
                          <Stats row={row} unit={unit} />
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </div>
          );
        })()
      )}
    </ColaboraFrame>
  );
}
