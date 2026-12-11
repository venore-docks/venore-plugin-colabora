import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { EmptyState, cn } from "@venore/plugin-sdk/ui";
import { getDirectorReport } from "../../index";
import { elapsedLabel } from "../../shared/format";
import { hrefWith } from "../../shared/manager-stats";
import { PERIODS, parseBasis, parsePeriod } from "../../shared/manager-insights";
import { surfaceFor, type SurfaceKey } from "../../shared/routes";
import { variation } from "../../shared/sector-report";
import type { DirectorReportData } from "../../features/get-director-report/types";
import { BlockedNotice } from "../public/shared";
import { LinkPending } from "../public/link-pending";
import { enterSurface } from "./context";
import { DirectorSectorTable } from "./director-sector-table";
import { DirectorStateList } from "./director-state-list";
import { ColaboraFrame } from "./frame";
import type { ViewQuery } from "./query";
import { BalanceChart } from "./dashboards/manager/charts/balance-chart";
import { FlowChart } from "./dashboards/manager/charts/flow-chart";
import { Legend, Panel } from "./director-panel";
import { DirectorPauses } from "./director-pauses";
import { DirectorStages } from "./director-stages";

// Abaixo disso (entraram + finalizados no período), o gráfico é ruído: vai uma frase no lugar (mesma regra do Início do gestor).
const MIN_FLOW_FOR_CHART = 5;

// `null` apaga o parâmetro; sem informar, ele continua como está na tela.
type LinkFn = (params: { periodo?: number; tempo?: string; lista?: string | null; de?: string | null; ate?: string | null }) => string;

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

function Kpi({ label, value, unit, alert, note, help, children }: { label: string; value: string; unit?: string; alert?: boolean; note: React.ReactNode; help?: string; children?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card p-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("mt-0.5 text-3xl leading-tight font-semibold tracking-tight tabular-nums", alert ? "text-destructive" : "text-foreground")}>
        {value}
        {unit && <span className="ms-1.5 text-sm font-medium">{unit}</span>}
      </dd>
      <dd className="mt-0.5 text-xs text-muted-foreground">{note}</dd>
      {help && <dd className="mt-1 text-xs text-muted-foreground/80">{help}</dd>}
      {children && <dd className="mt-2">{children}</dd>}
    </div>
  );
}

const strong = "font-semibold text-foreground";

function Report({ data, link, reportPath }: { data: DirectorReportData; link: LinkFn; reportPath: string }) {
  const { total, rows, flow, days, basis, daySeconds } = data;
  const unit = basis === "uteis" ? "úteis" : "corridos";
  const openDelta = variation(total.open, total.previousOpen);
  const flowChart = flow.entered + flow.finished >= MIN_FLOW_FOR_CHART;
  const updatedAt = new Date(data.measuredAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="text-xs text-muted-foreground">Atualizado às {updatedAt}.</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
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
      </div>
      <p className="text-xs text-muted-foreground">
        {basis === "uteis" ? "Horas úteis: conta só o expediente do calendário da instituição, sem noites, fins de semana e feriados." : "Tempo corrido: conta 24 horas por dia, inclusive noites, fins de semana e feriados."} Vale para os tempos desta tela.
      </p>

      {data.truncatedSectors.length > 0 && (
        <p className="text-sm text-muted-foreground" role="note">
          Em {data.truncatedSectors.join(", ")} a leitura chegou ao limite de chamados e considera os mais recentes: os números podem estar abaixo do real.
        </p>
      )}

      {/* 1. Três números: o estado de agora. */}
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi
          label="Em aberto agora"
          value={String(total.open)}
          note={openDelta === null ? "Sem comparação" : openDelta === 0 ? `Igual a ${days} dias atrás` : <><span className={strong}>{Math.abs(openDelta)} {openDelta < 0 ? "a menos" : "a mais"}</span> que há {days} dias</>}
        >
          {data.balance.length > 1 && <BalanceChart data={data.balance} compact />}
        </Kpi>
        <Kpi
          label="Sem responsável agora"
          value={String(total.unassigned)}
          note={total.unassigned > 0 && total.oldestUnassignedS !== null ? <>O mais antigo espera <span className={strong}>{elapsedLabel(total.oldestUnassignedS * 1000)}</span></> : "Todos os chamados têm responsável"}
        />
        <Kpi
          label="Prazo vencido agora"
          value={String(total.overdue)}
          alert={total.overdue > 0}
          note={
            <>
              {total.overdue > 0 && <span className="font-semibold text-destructive">Fora do prazo. </span>}
              {total.dueSoon > 0 ? `${total.overdue > 0 ? "Outros " : ""}${total.dueSoon} ${total.dueSoon === 1 ? "vence" : "vencem"} em breve` : total.overdue > 0 ? "Nenhum outro vence em breve" : "Nenhum vence em breve"}
            </>
          }
        />
      </dl>

      {/* 2. Movimento do período e onde estão os chamados abertos nele. */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Entraram e finalizados" hint={`Por ${flow.granularity}, nos últimos ${days} dias. Entraram ${flow.entered}, finalizados ${flow.finished}.`}>
          {flowChart ? (
            <FlowChart data={flow.buckets.map((bucket) => ({ label: bucket.label, entered: bucket.entered, finished: bucket.finished }))} granularity={flow.granularity} />
          ) : (
            <p className="text-sm text-muted-foreground">Pouco volume para um gráfico: ele aparece a partir de {MIN_FLOW_FOR_CHART} chamados no período.</p>
          )}
        </Panel>
        <DirectorStateList breakdown={data.breakdown} hrefs={{ week: link({ lista: "7", de: null, ate: null }), month: link({ lista: "30", de: null, ate: null }) }} action={reportPath} hidden={{ periodo: String(days), tempo: basis }} />
      </div>

      {/* 3. Setores: a peça principal. */}
      {rows.length === 0 ? (
        <EmptyState icon={<BarChart3 className="size-6" />} title="Nenhum setor para mostrar" description="A conta que lê o relatório precisa de acesso de leitura aos setores no Zammad." />
      ) : (
        <Panel
          title="Por setor"
          hint="Todos os setores. Clique no cabeçalho para ordenar e na seta para ver os subsetores e os chamados em aberto."
          aside={<Legend items={[{ label: "Com responsável", className: "bg-primary" }, { label: "Sem responsável", className: "bg-primary/30" }]} />}
          flush
        >
          <DirectorSectorTable rows={rows} childrenOf={data.children} managers={data.managers} ticketsOf={data.tickets} daySeconds={daySeconds} />
          <p className="mt-3 px-4 text-xs text-muted-foreground">Em aberto, sem responsável e prazo vencido são de agora. Entraram, finalizados e tempo são dos últimos {days} dias.</p>
        </Panel>
      )}

      {/* 4. Etapas e pausas. */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <DirectorStages general={data.stages} byArea={data.stagesByArea} areas={rows.map((row) => ({ key: row.key, label: row.label }))} days={days} unit={unit} />
        <DirectorPauses pauses={data.pauses} reasonsKnown={data.pauseReasonsKnown} />
      </div>

      <details className="text-sm text-muted-foreground">
        <summary className="w-fit cursor-pointer list-none font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">Como calculamos</summary>
        <ul className="mt-2 list-disc space-y-1 ps-5">
          <li>Prazo vencido: chamado em atendimento, com responsável, cuja data de entrega já passou.</li>
          <li>Sem responsável: chamado aberto que ninguém assumiu. A idade conta desde a abertura.</li>
          <li>Chamados abertos no período: os criados no período escolhido na própria lista, separados pela situação de hoje.</li>
          <li>Gestor: quem é gestor do setor no Zammad.</li>
          <li>Ficam fora: chamados de teste e os resolvidos na própria abertura.</li>
        </ul>
      </details>
    </div>
  );
}

// Visão da direção (Diretor Geral e quem tem a flag Relatório Geral): um painel com o estado de agora, o movimento do
// período, a tabela por setor (com os chamados em aberto de cada um) e os tempos por etapa. Mostra número, título,
// responsável e idade dos chamados, nunca o solicitante.
// A tela mostra os números e não dá veredito. Filtros na URL: ?periodo=7|30|90&tempo=uteis|corrido.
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
  if (!viewer.isDirector && !viewer.hasGeneralReport && !viewer.reportOnly) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={viewer} active="home" title="Visão da direção">
        <BlockedNotice title="Área do Diretor Geral" message="A visão da direção é do Diretor Geral." />
      </ColaboraFrame>
    );
  }

  const days = parsePeriod(query?.periodo);
  const basis = parseBasis(query?.tempo);
  // Período só da lista "Chamados abertos no período": a semana, os 30 dias (padrão) ou de/até informados.
  const listQuery = { lista: query?.lista, de: query?.de, ate: query?.ate };
  const result = await getDirectorReport({ days, basis, listWindow: listQuery });
  const pick = (value: string | null | undefined, current: string | undefined) => (value === undefined ? current : (value ?? undefined));
  const link: LinkFn = (params) => hrefWith(surface.report, { periodo: params.periodo ?? days, tempo: params.tempo ?? basis, lista: pick(params.lista, listQuery.lista), de: pick(params.de, listQuery.de), ate: pick(params.ate, listQuery.ate) });

  return (
    <ColaboraFrame surfaceKey={surfaceKey} viewer={viewer} active="report" title="Visão da direção" subtitle="Números de todos os setores e os chamados de cada um. Sem dados dos solicitantes.">
      {!result.success ? <BlockedNotice title="Visão da direção" message={result.error.message} /> : <Report data={result.data} link={link} reportPath={surface.report} />}
    </ColaboraFrame>
  );
}
