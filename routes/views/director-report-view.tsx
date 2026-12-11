import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { EmptyState, cn } from "@venore/plugin-sdk/ui";
import { getDirectorReport } from "../../index";
import { durationLabel, elapsedLabel } from "../../shared/format";
import { hrefWith } from "../../shared/manager-stats";
import { PERIODS, parseBasis, parsePeriod } from "../../shared/manager-insights";
import { surfaceFor, type SurfaceKey } from "../../shared/routes";
import { variation } from "../../shared/sector-report";
import type { DirectorReportData } from "../../features/get-director-report/types";
import { BlockedNotice } from "../public/shared";
import { LinkPending } from "../public/link-pending";
import { enterSurface } from "./context";
import { DirectorSectorTable } from "./director-sector-table";
import { ColaboraFrame } from "./frame";
import type { ViewQuery } from "./query";
import { BalanceChart } from "./dashboards/manager/charts/balance-chart";
import { FlowChart } from "./dashboards/manager/charts/flow-chart";
import { StageChart } from "./dashboards/manager/charts/stage-chart";

// Abaixo disso (entraram + finalizados no período), o gráfico é ruído: vai uma frase no lugar (mesma regra do Início do gestor).
const MIN_FLOW_FOR_CHART = 5;

type LinkFn = (params: { periodo?: number; tempo?: string }) => string;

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

// Um bloco do painel: título, uma linha que diz de quando é o dado, e o conteúdo. Um nível de caixa só.
function Panel({ title, hint, aside, className, children }: { title: string; hint?: React.ReactNode; aside?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("min-w-0 rounded-lg border bg-card p-4", className)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Kpi({ label, value, unit, alert, note, children }: { label: string; value: string; unit?: string; alert?: boolean; note: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card p-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("mt-0.5 text-3xl leading-tight font-semibold tracking-tight tabular-nums", alert ? "text-destructive" : "text-foreground")}>
        {value}
        {unit && <span className="ms-1.5 text-sm font-medium">{unit}</span>}
      </dd>
      <dd className="mt-0.5 text-xs text-muted-foreground">{note}</dd>
      {children && <dd className="mt-2">{children}</dd>}
    </div>
  );
}

function Legend({ items }: { items: { label: string; className: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-sm", item.className)} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

const strong = "font-semibold text-foreground";

function Report({ data, link }: { data: DirectorReportData; link: LinkFn }) {
  const { total, rows, flow, stages, pauseReasons, days, basis, daySeconds } = data;
  const unit = basis === "uteis" ? "úteis" : "corridos";
  const openDelta = variation(total.open, total.previousOpen);
  const leadDelta = total.leadTimeS !== null && total.previousLeadTimeS !== null ? total.leadTimeS - total.previousLeadTimeS : null;
  const lead = total.leadTimeS === null ? null : durationLabel(total.leadTimeS, daySeconds).split(" ");
  const flowChart = flow.entered + flow.finished >= MIN_FLOW_FOR_CHART;
  const stageData = (stages ?? []).map((bar) => ({ label: bar.label, hours: Math.round((bar.averageS / 3600) * 10) / 10, tickets: bar.tickets, turn: bar.turn, bottleneck: bar.bottleneck }));
  const pausedTotal = pauseReasons.reduce((acc, entry) => acc + entry.count, 0);
  const turns = [
    { label: "Gestor decide", value: total.inDecision, hint: "Novo, Em análise, Autorizado, Reavaliação" },
    { label: "Equipe atende", value: total.inService, hint: "Atribuído, Em andamento, Em pausa" },
    { label: "Solicitante responde", value: total.withRequester, hint: "Aguardando solicitante, Concluído, Não autorizado" },
  ];
  const turnMax = Math.max(1, ...turns.map((turn) => turn.value));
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

      {data.truncatedSectors.length > 0 && (
        <p className="text-sm text-muted-foreground" role="note">
          Em {data.truncatedSectors.join(", ")} a leitura chegou ao limite de chamados e considera os mais recentes: os números podem estar abaixo do real.
        </p>
      )}

      {/* 1. Quatro números: o estado de agora e a velocidade do período. */}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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
        <Kpi
          label={`Tempo até finalizar · ${days} dias`}
          value={lead ? lead[0] : "—"}
          unit={lead ? (lead[1] === "d" ? `dias ${unit}` : `horas ${basis === "uteis" ? "úteis" : "corridas"}`) : undefined}
          note={
            total.leadTimeS === null ? "Nenhum chamado finalizado no período" : leadDelta === null ? "Sem comparação" : leadDelta === 0 ? `Igual aos ${days} dias antes` : (
              <>
                <span className={strong}>{durationLabel(Math.abs(leadDelta), daySeconds)} {leadDelta < 0 ? "mais rápido" : "mais lento"}</span> que nos {days} dias antes
              </>
            )
          }
        />
      </dl>

      {/* 2. Movimento do período e de quem é a vez. */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Entraram e finalizados" hint={`Por ${flow.granularity}, nos últimos ${days} dias. Entraram ${flow.entered}, finalizados ${flow.finished}.`}>
          {flowChart ? (
            <FlowChart data={flow.buckets.map((bucket) => ({ label: bucket.label, entered: bucket.entered, finished: bucket.finished }))} granularity={flow.granularity} />
          ) : (
            <p className="text-sm text-muted-foreground">Pouco volume para um gráfico: ele aparece a partir de {MIN_FLOW_FOR_CHART} chamados no período.</p>
          )}
        </Panel>
        <Panel title="De quem é a vez" hint={`Os ${total.open} em aberto, agora.`}>
          <ul className="space-y-4">
            {turns.map((turn) => (
              <li key={turn.label} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="text-foreground">{turn.label}</span>
                  <span className="tabular-nums">
                    <span className={strong}>{turn.value}</span>
                    <span className="text-muted-foreground"> · {total.open > 0 ? Math.round((turn.value / total.open) * 100) : 0}%</span>
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${(turn.value / turnMax) * 100}%` }} />
                </div>
                <p className="text-xs text-muted-foreground">{turn.hint}</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {/* 3. Setores: a peça principal. */}
      {rows.length === 0 ? (
        <EmptyState icon={<BarChart3 className="size-6" />} title="Nenhum setor para mostrar" description="A conta que lê o relatório precisa de acesso de leitura aos setores no Zammad." />
      ) : (
        <Panel
          title="Por setor"
          hint="Todos os setores. Clique no cabeçalho para ordenar e na seta para ver os subsetores."
          aside={<Legend items={[{ label: "Com responsável", className: "bg-primary" }, { label: "Sem responsável", className: "bg-primary/30" }]} />}
          className="px-0"
        >
          <DirectorSectorTable rows={rows} childrenOf={data.children} managers={data.managers} daySeconds={daySeconds} />
          <p className="mt-3 px-4 text-xs text-muted-foreground">Em aberto, sem responsável e prazo vencido são de agora. Entraram, finalizados e tempo são dos últimos {days} dias.</p>
        </Panel>
      )}

      {/* 4. Etapas e pausas. */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel
          title="Tempo médio em cada etapa"
          hint={`Horas ${unit}, nos últimos ${days} dias.`}
          aside={<Legend items={[{ label: "Equipe", className: "bg-primary" }, { label: "Espera do solicitante", className: "bg-muted-foreground/30" }]} />}
        >
          {stages === null ? (
            <p className="text-sm text-muted-foreground">Os registros de tempo estão indisponíveis agora. Os outros blocos seguem atualizados.</p>
          ) : stageData.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum tempo registrado no período ainda. Os registros completam sozinhos conforme o Colabora é usado.</p>
          ) : (
            <StageChart data={stageData} unit={unit} highlightBottleneck={false} team="var(--primary)" />
          )}
        </Panel>
        <Panel title="Em pausa agora" hint={pausedTotal === 0 ? undefined : `${pausedTotal} ${pausedTotal === 1 ? "chamado" : "chamados"}, por motivo.`}>
          {pausedTotal === 0 ? (
            <p className="text-sm text-muted-foreground">{stages === null ? "Indisponível agora." : "Nenhum chamado em pausa."}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {pauseReasons.map((entry) => (
                <li key={entry.reason} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 text-foreground">{entry.label}</span>
                  <span className="font-semibold tabular-nums text-foreground">{entry.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <details className="text-sm text-muted-foreground">
        <summary className="w-fit cursor-pointer list-none font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">Como calculamos</summary>
        <ul className="mt-2 list-disc space-y-1 ps-5">
          <li>Prazo vencido: chamado em atendimento, com responsável, cuja data de entrega já passou.</li>
          <li>Sem responsável: chamado aberto que ninguém assumiu. A idade conta desde a abertura.</li>
          <li>Tempo até finalizar: o valor do meio (mediana) entre os finalizados no período, da abertura até Finalizado.</li>
          <li>Gestor: quem é gestor do setor no Zammad.</li>
          <li>Ficam fora: chamados de teste e os resolvidos na própria abertura.</li>
        </ul>
      </details>
    </div>
  );
}

// Visão da direção (Diretor Geral e quem tem a flag Relatório Geral): um painel com o estado de agora, o movimento do
// período, a tabela por setor e os tempos por etapa. Só números agregados: nenhum chamado individual nem solicitante.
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
  const result = await getDirectorReport({ days, basis });
  const link: LinkFn = (params) => hrefWith(surface.report, { periodo: params.periodo ?? days, tempo: params.tempo ?? basis });

  return (
    <ColaboraFrame surfaceKey={surfaceKey} viewer={viewer} active="report" title="Visão da direção" subtitle="Números de todos os setores. Nenhum chamado individual.">
      {!result.success ? <BlockedNotice title="Visão da direção" message={result.error.message} /> : <Report data={result.data} link={link} />}
    </ColaboraFrame>
  );
}
