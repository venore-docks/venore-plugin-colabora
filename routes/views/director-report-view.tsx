import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { EmptyState, cn } from "@venore/plugin-sdk/ui";
import { getDirectorReport } from "../../index";
import { durationLabel } from "../../shared/format";
import { hrefWith } from "../../shared/manager-stats";
import { PERIODS, parseBasis, parsePeriod } from "../../shared/manager-insights";
import { surfaceFor, type SurfaceKey } from "../../shared/routes";
import { parseArea } from "../../shared/sector-tree";
import { attentionRows, type SectorReportRow } from "../../shared/sector-report";
import type { DirectorReportData } from "../../features/get-director-report/types";
import { BlockedNotice, LIST_CLASS } from "../public/shared";
import { LinkPending } from "../public/link-pending";
import { enterSurface } from "./context";
import { ColaboraFrame } from "./frame";
import type { ViewQuery } from "./query";
import { FlowChart } from "./dashboards/manager/charts/flow-chart";
import { StageChart } from "./dashboards/manager/charts/stage-chart";

// Abaixo disso (entraram + finalizados no período), o gráfico é ruído: vai uma frase no lugar (mesma regra do Início do gestor).
const MIN_FLOW_FOR_CHART = 5;

type LinkFn = (params: { area?: string | null; periodo?: number; tempo?: string }) => string;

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

// Um bloco: título com a pergunta, uma linha de explicação e o conteúdo. Um nível de caixa só.
function Panel({ title, description, footer, children }: { title: string; description: string; footer?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex h-full min-w-0 flex-col gap-3 rounded-lg border bg-card p-4" aria-label={title}>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      {children}
      {footer && <div className="mt-auto border-t pt-2.5 text-xs text-muted-foreground">{footer}</div>}
    </section>
  );
}

// "Entraram × finalizados" etc.: uma faixa, números separados por divisórias. Cor só no prazo vencido.
function Kpi({ label, value, hint, alert, wide }: { label: string; value: string | number; hint: string; alert?: boolean; wide?: boolean }) {
  return (
    <div className={cn("min-w-0 space-y-0.5 bg-card px-4 py-3", wide && "col-span-2 md:col-span-1")}>
      <dt className="truncate text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("text-2xl font-semibold tracking-tight tabular-nums", alert ? "text-destructive" : "text-foreground")}>{value}</dd>
      <dd className="text-xs text-muted-foreground">{hint}</dd>
    </div>
  );
}

function trendText(row: Pick<SectorReportRow, "leadTimeS" | "previousLeadTimeS">, daySeconds: number, days: number): string | null {
  if (row.leadTimeS === null || row.previousLeadTimeS === null) return null;
  const delta = row.leadTimeS - row.previousLeadTimeS;
  if (Math.abs(delta) < 60) return `igual aos ${days} dias antes`;
  return `${delta < 0 ? "−" : "+"}${durationLabel(Math.abs(delta), daySeconds)} vs. ${days} dias antes`;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

// A frase que resume: onde está concentrado o que pede ação.
function verdictOf(total: SectorReportRow, attention: SectorReportRow[], sectorWord: string): string {
  if (total.overdue === 0 && total.unassigned === 0) return "Nenhum prazo vencido nem chamado sem responsável.";
  if (total.overdue === 0) return `${plural(total.unassigned, "chamado está", "chamados estão")} sem responsável, sem nenhum prazo vencido.`;
  const sum = attention.reduce((acc, row) => acc + row.overdue, 0);
  const where = attention.length === 1 ? `${attention[0].label} concentra` : `${attention.length} ${sectorWord}s concentram`;
  return `${where} ${sum} dos ${plural(total.overdue, "prazo vencido", "prazos vencidos")}.`;
}

function StateBar({ row }: { row: SectorReportRow }) {
  const total = row.inDecision + row.inService + row.withRequester;
  if (total === 0) return <div className="h-2.5 rounded-full bg-muted" aria-hidden="true" />;
  const part = (value: number) => ({ width: `${(value / total) * 100}%` });
  return (
    <div
      className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted"
      role="img"
      aria-label={`${row.inDecision} aguardando decisão, ${row.inService} com a equipe, ${row.withRequester} com o solicitante`}
    >
      <span className="bg-foreground/60" style={part(row.inDecision)} />
      <span className="bg-foreground/35" style={part(row.inService)} />
      <span className="bg-foreground/15" style={part(row.withRequester)} />
    </div>
  );
}

function Num({ label, value, alert, signed }: { label: string; value: number; alert?: boolean; signed?: boolean }) {
  const text = signed && value > 0 ? `+${value}` : String(value);
  return (
    <div className="md:text-end">
      <span className="block text-xs text-muted-foreground md:hidden">{label}</span>
      <span className={cn("text-sm font-medium tabular-nums", alert ? "text-destructive" : value === 0 ? "font-normal text-muted-foreground" : "text-foreground")}>{text}</span>
    </div>
  );
}

const ROW_GRID = "md:grid md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_3.5rem_3.5rem_3.5rem_4rem_7rem] md:items-center md:gap-x-4";

function SectorRow({ row, data, link }: { row: SectorReportRow; data: DirectorReportData; link: LinkFn }) {
  const opens = !data.area && row.groupIds.length > 1;
  const trend = trendText(row, data.daySeconds, data.days);
  return (
    <li className={cn("space-y-3 px-4 py-3", ROW_GRID)}>
      <div className="min-w-0">
        {opens ? (
          <Link href={link({ area: row.key })} className="inline-flex items-center gap-2 text-sm font-medium text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            {row.label}
            <span className="text-xs font-normal text-muted-foreground">subsetores</span>
            <LinkPending />
          </Link>
        ) : (
          <p className="text-sm font-medium text-foreground">{row.label}</p>
        )}
      </div>
      <StateBar row={row} />
      <div className="grid grid-cols-4 gap-3 md:contents">
        <Num label="Em aberto" value={row.open} />
        <Num label="Vencidos" value={row.overdue} alert={row.overdue > 0} />
        <Num label="Sem resp." value={row.unassigned} />
        <Num label="Entrou − saiu" value={row.entered - row.finished} signed />
      </div>
      <div className="md:text-end">
        <span className="block text-xs text-muted-foreground md:hidden">Tempo até finalizar</span>
        <span className="text-sm tabular-nums text-foreground">{row.leadTimeS === null ? "—" : durationLabel(row.leadTimeS, data.daySeconds)}</span>
        {trend && <span className="block text-xs text-muted-foreground">{trend}</span>}
      </div>
    </li>
  );
}

function Report({ data, link }: { data: DirectorReportData; link: LinkFn }) {
  const { total, rows, flow, stages, pauseReasons, days, basis, daySeconds } = data;
  const unit = basis === "uteis" ? "úteis" : "corridos";
  const sectorWord = data.area ? "subsetor" : "setor";
  const attention = attentionRows(rows);
  const balance = flow.entered - flow.finished;
  const flowChart = flow.entered + flow.finished >= MIN_FLOW_FOR_CHART;
  const trend = trendText(total, daySeconds, days);
  const stageData = (stages ?? []).map((bar) => ({ label: bar.label, hours: Math.round((bar.averageS / 3600) * 10) / 10, tickets: bar.tickets, turn: bar.turn, bottleneck: bar.bottleneck }));
  const bottleneck = (stages ?? []).find((bar) => bar.bottleneck);
  const pausedTotal = pauseReasons.reduce((acc, entry) => acc + entry.count, 0);
  const topReason = pauseReasons[0];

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

      <section aria-labelledby="report-attention" className="rounded-lg border bg-card">
        <div className="space-y-1 p-4">
          <h2 id="report-attention" className="text-xs font-normal text-muted-foreground">
            {data.area ? `${data.area.label}: resumo` : "Precisa da sua atenção"}
          </h2>
          <p className="text-base font-semibold text-foreground">{verdictOf(total, attention, sectorWord)}</p>
        </div>
        {attention.length > 0 && (
          <ul className="divide-y border-t">
            {attention.map((row, index) => {
              const opens = !data.area && row.groupIds.length > 1;
              return (
                <li key={row.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
                  <p className="min-w-0 text-sm text-foreground">
                    <span className="font-medium">{row.label}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {plural(row.overdue, "vencido", "vencidos")}
                      {row.unassigned > 0 ? `, ${row.unassigned} sem responsável` : ""} · {row.open} em aberto
                    </span>
                  </p>
                  {/* Uma ação principal por bloco: só o primeiro da lista é cheio. */}
                  {opens && (
                    <Link
                      href={link({ area: row.key })}
                      className={cn(
                        "inline-flex h-8 items-center gap-2 rounded-md border px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        index === 0 ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90" : "bg-card text-foreground hover:bg-muted",
                      )}
                    >
                      Ver subsetores
                      <LinkPending />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="Números do período" className="overflow-hidden rounded-lg border bg-card">
        <dl className="grid grid-cols-2 gap-px bg-border md:grid-cols-5">
          <Kpi label="Em aberto" value={total.open} hint={`${total.inDecision} esperam decisão`} />
          <Kpi label="Prazo vencido" value={total.overdue} alert={total.overdue > 0} hint={`${total.dueSoon} vencem em breve`} />
          <Kpi label="Sem responsável" value={total.unassigned} hint={total.unassigned > 0 ? "parados na fila" : "tudo atribuído"} />
          <Kpi label="Entraram × finalizados" value={`${total.entered} × ${total.finished}`} hint={`últimos ${days} dias`} />
          <Kpi label="Tempo até finalizar" value={total.leadTimeS === null ? "—" : durationLabel(total.leadTimeS, daySeconds)} hint={trend ?? `mediana, horas ${unit}`} wide />
        </dl>
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Panel
          title="A fila cresce ou encolhe?"
          description={`Chamados que entraram e que foram finalizados, por ${flow.granularity}`}
          footer={
            balance === 0
              ? "Entrou e saiu o mesmo tanto."
              : `${balance > 0 ? `Entraram ${balance} a mais do que saíram: a fila está crescendo.` : `Saíram ${-balance} a mais do que entraram: a fila está encolhendo.`}`
          }
        >
          {flowChart ? (
            <FlowChart data={flow.buckets.map((bucket) => ({ label: bucket.label, entered: bucket.entered, finished: bucket.finished }))} granularity={flow.granularity} />
          ) : (
            <p className="text-sm text-muted-foreground">Pouco volume para mostrar tendência: o gráfico aparece a partir de {MIN_FLOW_FOR_CHART} chamados no período.</p>
          )}
        </Panel>

        <Panel
          title="Onde o fluxo demora?"
          description={`Tempo médio em cada etapa, horas ${unit}`}
          footer={
            stages === null ? undefined : (
              <div className="space-y-1">
                {bottleneck && (
                  <p>
                    Gargalo da equipe: <strong className="font-medium text-foreground">{bottleneck.label}</strong>, {durationLabel(bottleneck.averageS, daySeconds)} em média. Em cinza claro, a vez do solicitante.
                  </p>
                )}
                {topReason && pausedTotal > 0 && (
                  <p>
                    Em pausa agora: {pausedTotal}. Motivo mais comum: <strong className="font-medium text-foreground">{topReason.label}</strong> ({topReason.count}).
                  </p>
                )}
              </div>
            )
          }
        >
          {stages === null ? (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Os registros de tempo estão indisponíveis agora. Os outros blocos seguem atualizados.</p>
          ) : stageData.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Nenhum tempo registrado no período ainda. Os registros completam sozinhos conforme o Colabora é usado.</p>
          ) : (
            <StageChart data={stageData} unit={unit} />
          )}
        </Panel>
      </div>

      {data.truncatedSectors.length > 0 && (
        <p className="text-sm text-muted-foreground" role="note">
          Em {data.truncatedSectors.join(", ")} a leitura chegou ao limite de chamados e considera os mais recentes: os números podem estar abaixo do real.
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState icon={<BarChart3 className="size-6" />} title="Nenhum setor para mostrar" description="O papel Diretor Geral precisa de acesso de leitura aos setores no Zammad." />
      ) : (
        <section aria-labelledby="report-rows" className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="report-rows" className="text-sm font-semibold text-foreground">
              {data.area ? "Subsetores" : "Por setor"} <span className="font-normal text-muted-foreground">(mais atenção primeiro)</span>
            </h2>
            <p className="flex flex-wrap gap-x-4 text-xs text-muted-foreground" aria-hidden="true">
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-foreground/60" />Decisão</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-foreground/35" />Equipe</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-foreground/15" />Solicitante</span>
            </p>
          </div>
          <div className={LIST_CLASS}>
            <div className={cn("hidden border-b px-4 py-2 text-xs text-muted-foreground", ROW_GRID)} aria-hidden="true">
              <span>{data.area ? "Subsetor" : "Setor"}</span>
              <span>Onde estão os abertos</span>
              <span className="text-end">Abertos</span>
              <span className="text-end">Vencidos</span>
              <span className="text-end">Sem resp.</span>
              <span className="text-end">Entrou − saiu</span>
              <span className="text-end">Até finalizar</span>
            </div>
            <ul className="divide-y">
              {rows.map((row) => (
                <SectorRow key={row.key} row={row} data={data} link={link} />
              ))}
            </ul>
          </div>
          <p className="text-xs text-muted-foreground">
            Tempo até finalizar: mediana da abertura a Finalizado, em horas {unit}. Chamados de teste e resolvidos na abertura não entram.
          </p>
        </section>
      )}
    </div>
  );
}

// Visão da direção (só o Diretor Geral): como a instituição está, em números, sem nenhum chamado individual. Primeiro o
// que pede ação, depois os números do período, a tendência (fila, etapas) e por fim cada setor. Filtros na URL:
// ?area=<setor principal> abre os subsetores, &periodo=7|30|90&tempo=uteis|corrido.
export async function DirectorReportView({ surfaceKey, query }: { surfaceKey: SurfaceKey; query?: ViewQuery }) {
  const surface = surfaceFor(surfaceKey);
  const entered = await enterSurface(surface.report);
  if (!entered.ok) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={null} active="report" title="Visão da direção">
        <BlockedNotice title="Visão da direção" message={entered.message} />
      </ColaboraFrame>
    );
  }
  const { viewer } = entered;
  if (!viewer.isDirector) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={viewer} active="home" title="Visão da direção">
        <BlockedNotice title="Área do Diretor Geral" message="A visão da direção é do Diretor Geral." />
      </ColaboraFrame>
    );
  }

  const area = parseArea(query?.area);
  const days = parsePeriod(query?.periodo);
  const basis = parseBasis(query?.tempo);
  const result = await getDirectorReport({ area, days, basis });
  const link: LinkFn = (params) =>
    hrefWith(surface.report, { area: params.area === null ? undefined : (params.area ?? area), periodo: params.periodo ?? days, tempo: params.tempo ?? basis });

  return (
    <ColaboraFrame
      surfaceKey={surfaceKey}
      viewer={viewer}
      active="report"
      title={result.success && result.data.area ? result.data.area.label : "Visão da direção"}
      subtitle="Como a instituição está: prazos, fluxo e carga de cada setor. Só números, nenhum chamado individual."
      backHref={result.success && result.data.area ? link({ area: null }) : undefined}
      backLabel="Todos os setores"
    >
      {!result.success ? <BlockedNotice title="Visão da direção" message={result.error.message} /> : <Report data={result.data} link={link} />}
    </ColaboraFrame>
  );
}
