import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { EmptyState, cn } from "@venore/plugin-sdk/ui";
import { getDirectorReport } from "../../index";
import { durationLabel, elapsedLabel, hoursWithDays } from "../../shared/format";
import { hrefWith } from "../../shared/manager-stats";
import { PERIODS, parseBasis, parsePeriod } from "../../shared/manager-insights";
import { surfaceFor, type SurfaceKey } from "../../shared/routes";
import { SITUATION_LABELS, countNoun, headlineOf, rankByAttention, situationOf, variation, type Headline, type SectorReportRow, type Situation } from "../../shared/sector-report";
import type { DirectorReportData } from "../../features/get-director-report/types";
import { BlockedNotice, LIST_CLASS } from "../public/shared";
import { LinkPending } from "../public/link-pending";
import { enterSurface } from "./context";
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

// "Agora" = como está neste instante; "No período" = o que aconteceu nos últimos N dias. Toda faixa diz qual é.
function Scope({ children }: { children: React.ReactNode }) {
  return <span className="text-xs font-normal text-muted-foreground">{children}</span>;
}

// Variação sobre o período anterior. null = sem comparação (nunca um zero inventado). Pior = seta para cima.
function Change({ value, days, unit = "" }: { value: number | null; days: number; unit?: string }) {
  if (value === null) return <span className="text-muted-foreground">sem comparação</span>;
  if (value === 0) return <span className="text-muted-foreground">igual a {days} dias antes</span>;
  return (
    <span className="text-muted-foreground">
      <strong className="font-semibold text-foreground">
        {value > 0 ? "▲ +" : "▼ −"}
        {Math.abs(value)}
        {unit}
      </strong>{" "}
      {value > 0 ? "piorou" : "melhorou"} vs. {days} dias antes
    </span>
  );
}

function Kpi({ label, value, alert, children }: { label: string; value: number; alert?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-w-0 bg-card px-4 py-3">
      <dt className="text-xs text-muted-foreground">
        {label} <Scope>· agora</Scope>
      </dt>
      <dd className={cn("text-3xl font-semibold tracking-tight tabular-nums", alert ? "text-destructive" : "text-foreground")}>{value}</dd>
      <dd className="text-xs">
        {alert && <strong className="font-semibold text-destructive">fora do prazo · </strong>}
        {children}
      </dd>
    </div>
  );
}

function Lead({ headline, days }: { headline: Headline; days: number }) {
  const mgr = (names: string[]) => (names.length > 0 ? `Gestor: ${names.join(" e ")}.` : "Sem gestor definido para esse setor.");
  if (headline.kind === "em_dia") {
    return (
      <>
        <p className="text-xl font-semibold tracking-tight text-foreground">Tudo em dia. Nenhum prazo vencido e nenhum chamado sem responsável.</p>
        <p className="text-muted-foreground">{headline.open} chamados em aberto, todos com responsável e dentro do prazo.</p>
      </>
    );
  }
  if (headline.kind === "unico_vencido") {
    return (
      <>
        <p className="text-xl font-semibold tracking-tight text-foreground">
          O único prazo vencido está em <span className="text-destructive">{headline.sector}</span>.
        </p>
        <p className="text-muted-foreground">{mgr(headline.managers)} O resto da instituição está em dia.</p>
      </>
    );
  }
  return (
    <>
      <p className="text-xl leading-snug font-semibold tracking-tight text-foreground">
        O maior problema está em {headline.sector}:{" "}
        {headline.overdue > 0 && <span className="text-destructive">{countNoun(headline.overdue, "prazo vencido", "prazos vencidos")}</span>}
        {headline.overdue > 0 && headline.unassigned > 0 && " e "}
        {headline.unassigned > 0 && <span>{countNoun(headline.unassigned, "chamado sem responsável", "chamados sem responsável")}</span>}
        {headline.oldestUnassignedDays !== null && headline.unassigned > 0 && <span className="font-normal text-muted-foreground"> (o mais antigo há {headline.oldestUnassignedDays === 0 ? "menos de 1 dia" : countNoun(headline.oldestUnassignedDays, "dia", "dias")})</span>}.
      </p>
      <p className="text-muted-foreground">
        {mgr(headline.managers)}
        {headline.others.length > 0 && ` Também pedem atenção: ${headline.others.join(", ")}${headline.moreOthers > 0 ? ` e mais ${headline.moreOthers}` : ""}.`}
      </p>
      <span className="sr-only">Comparado com {days} dias antes nos números abaixo.</span>
    </>
  );
}

// Situação sempre com TEXTO além da cor: vermelho só no crítico (e no que está fora do prazo); atenção em tom de aviso.
function SituationBadge({ situation }: { situation: Situation }) {
  const tone = situation === "critico" ? "text-destructive" : situation === "atencao" ? "text-warning" : "text-success";
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-semibold", tone)}>
      <span className="size-2 rounded-full bg-current" aria-hidden="true" />
      {SITUATION_LABELS[situation]}
    </span>
  );
}

function Cell({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <span className="block text-xs text-muted-foreground md:hidden">{label}</span>
      {children}
    </div>
  );
}

const ROW_GRID = "grid grid-cols-2 gap-x-4 gap-y-2 md:grid-cols-[minmax(0,1.3fr)_6.5rem_4.5rem_4.5rem_7.5rem_8rem_minmax(0,1fr)_5.5rem] md:items-center";

function Num({ value, alert }: { value: number; alert?: boolean }) {
  return <span className={cn("text-sm font-medium tabular-nums md:block md:text-end", alert ? "text-destructive" : value === 0 ? "font-normal text-muted-foreground" : "text-foreground")}>{value}</span>;
}

function openChange(row: SectorReportRow, days: number): string {
  const delta = variation(row.open, row.previousOpen);
  if (delta === null || delta === 0) return delta === 0 ? "em aberto igual" : "sem comparação";
  return `${delta > 0 ? "▲ +" : "▼ −"}${Math.abs(delta)} em aberto vs. ${days} d`;
}

function RowBody({ row, data, managers, children }: { row: SectorReportRow; data: DirectorReportData; managers: string[]; children?: React.ReactNode }) {
  const situation = situationOf(row, data.thresholds);
  return (
    <div className={cn(ROW_GRID, "px-4 py-3")}>
      <div className="col-span-2 min-w-0 md:col-span-1">
        <p className="text-sm font-semibold text-foreground">{row.label}</p>
        <p className="text-xs text-muted-foreground">{row.open} em aberto</p>
      </div>
      <Cell label="Situação">
        <SituationBadge situation={situation} />
      </Cell>
      <Cell label="Sem resp.">
        <Num value={row.unassigned} />
      </Cell>
      <Cell label="Vencidos">
        <Num value={row.overdue} alert={row.overdue > 0} />
      </Cell>
      <Cell label="Mais antigo sem resp.">
        <span className="text-sm tabular-nums text-foreground md:block md:text-end">{row.unassigned > 0 && row.oldestUnassignedS !== null ? elapsedLabel(row.oldestUnassignedS * 1000) : "—"}</span>
      </Cell>
      <Cell label="Tendência">
        <span className="text-xs text-foreground">{openChange(row, data.days)}</span>
      </Cell>
      <Cell label="Gestor">
        {managers.length === 0 ? (
          <span className="text-sm text-muted-foreground italic">Sem gestor definido</span>
        ) : (
          <span className="text-sm text-foreground" title={managers.join(", ")}>
            {managers[0]}
            {managers.length > 1 && <span className="text-muted-foreground"> +{managers.length - 1}</span>}
          </span>
        )}
      </Cell>
      {children}
    </div>
  );
}

// Um setor com problema. Detalhar abre os subsetores aqui mesmo (sem trocar de página): fechar é o mesmo botão.
function SectorItem({ row, data }: { row: SectorReportRow; data: DirectorReportData }) {
  const kids = rankByAttention(data.children[row.key] ?? [], data.thresholds).filter((kid) => kid.open > 0 || kid.unassigned > 0 || kid.overdue > 0);
  const managers = data.managers[row.key] ?? [];
  const toggle = (
    <span className="col-span-2 inline-flex h-8 items-center justify-center rounded-md border bg-card px-3 text-sm font-medium text-foreground group-hover:bg-muted md:col-span-1">
      <span className="[details[open]_&]:hidden">Detalhar</span>
      <span className="hidden [details[open]_&]:inline">Fechar</span>
    </span>
  );
  return (
    <li>
      <details className="group">
        <summary className="cursor-pointer list-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
          <RowBody row={row} data={data} managers={managers}>
            {toggle}
          </RowBody>
        </summary>
        <div className="space-y-1 border-t border-dashed bg-muted/40 px-4 py-3">
          {kids.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {row.label} não tem subsetores. Aqui: {countNoun(row.unassigned, "chamado sem responsável", "chamados sem responsável")} e {countNoun(row.overdue, "prazo vencido", "prazos vencidos")}. A decisão pendente é do gestor ({managers[0] ?? "sem gestor definido"}).
            </p>
          ) : (
            <>
              <h3 className="text-xs font-semibold text-foreground">Subsetores de {row.label}</h3>
              <ul className="divide-y">
                {kids.map((kid) => (
                  <li key={kid.key} className="-mx-4">
                    <RowBody row={kid} data={data} managers={data.managers[kid.key] ?? managers} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </details>
    </li>
  );
}

// Bloco recolhido (nativo, acessível): título + o que tem dentro.
function Fold({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-lg border bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        <span>
          {title} {hint && <span className="font-normal text-muted-foreground">· {hint}</span>}
        </span>
        <span className="text-sm font-medium text-primary">
          <span className="[details[open]_&]:hidden">Mostrar</span>
          <span className="hidden [details[open]_&]:inline">Recolher</span>
        </span>
      </summary>
      <div className="space-y-6 border-t p-4">{children}</div>
    </details>
  );
}

function Mini({ label, scope, value, hint }: { label: string; scope: string; value: string; hint: React.ReactNode }) {
  return (
    <div className="min-w-0 bg-card px-3 py-3">
      <dt className="text-xs text-muted-foreground">
        {label} <Scope>· {scope}</Scope>
      </dt>
      <dd className="text-xl font-semibold tabular-nums text-foreground">{value}</dd>
      <dd className="text-xs text-muted-foreground">{hint}</dd>
    </div>
  );
}

function Report({ data, link }: { data: DirectorReportData; link: LinkFn }) {
  const { total, rows, flow, stages, pauseReasons, days, basis, daySeconds, thresholds } = data;
  const unit = basis === "uteis" ? "úteis" : "corridos";
  const ranked = rankByAttention(rows, thresholds);
  const withProblem = ranked.filter((row) => situationOf(row, thresholds) !== "em_dia");
  const calm = ranked.filter((row) => situationOf(row, thresholds) === "em_dia");
  const headline = headlineOf(ranked, total, data.managers, thresholds);
  const flowChart = flow.entered + flow.finished >= MIN_FLOW_FOR_CHART;
  const stageData = (stages ?? []).map((bar) => ({ label: bar.label, hours: Math.round((bar.averageS / 3600) * 10) / 10, tickets: bar.tickets, turn: bar.turn, bottleneck: bar.bottleneck }));
  const bottleneck = (stages ?? []).find((bar) => bar.bottleneck);
  const requesterStages = (stages ?? []).filter((bar) => bar.turn === "solicitante").map((bar) => bar.label);
  const pausedTotal = pauseReasons.reduce((acc, entry) => acc + entry.count, 0);
  const topReason = pauseReasons[0];
  const leadDelta = total.leadTimeS !== null && total.previousLeadTimeS !== null ? total.leadTimeS - total.previousLeadTimeS : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <nav aria-label="Período das comparações" className="flex flex-wrap gap-2">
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

      <section aria-labelledby="lead-title" className="space-y-1.5 rounded-lg border bg-card p-5">
        <h2 id="lead-title" className="text-xs font-medium text-muted-foreground">
          Agora · o que pede a sua atenção
        </h2>
        <Lead headline={headline} days={days} />
      </section>

      <section aria-label="Indicadores de agora" className="overflow-hidden rounded-lg border">
        <dl className="grid gap-px bg-border sm:grid-cols-3">
          <Kpi label="Sem responsável" value={total.unassigned}>
            <Change value={null} days={days} />
          </Kpi>
          <Kpi label="Prazo vencido" value={total.overdue} alert={total.overdue > 0}>
            <Change value={null} days={days} />
          </Kpi>
          <Kpi label="Em aberto" value={total.open}>
            <Change value={variation(total.open, total.previousOpen)} days={days} />
          </Kpi>
        </dl>
      </section>

      {data.truncatedSectors.length > 0 && (
        <p className="text-sm text-muted-foreground" role="note">
          Em {data.truncatedSectors.join(", ")} a leitura chegou ao limite de chamados e considera os mais recentes: os números podem estar abaixo do real.
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState icon={<BarChart3 className="size-6" />} title="Nenhum setor para mostrar" description="O papel Diretor Geral precisa de acesso de leitura aos setores no Zammad." />
      ) : (
        <section aria-labelledby="sectors-title" className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 id="sectors-title" className="text-sm font-semibold text-foreground">
              Setores que pedem atenção
            </h2>
            <Scope>Agora · do mais crítico ao menos</Scope>
          </div>
          <div className={LIST_CLASS}>
            {withProblem.length > 0 ? (
              <>
                <div className={cn(ROW_GRID, "hidden border-b px-4 py-2 text-xs text-muted-foreground md:grid")} aria-hidden="true">
                  <span>Setor</span>
                  <span>Situação</span>
                  <span className="text-end">Sem resp.</span>
                  <span className="text-end">Vencidos</span>
                  <span className="text-end">Mais antigo sem resp.</span>
                  <span>Tendência</span>
                  <span>Gestor</span>
                  <span />
                </div>
                <ul className="divide-y">
                  {withProblem.map((row) => (
                    <SectorItem key={row.key} row={row} data={data} />
                  ))}
                </ul>
              </>
            ) : (
              <p className="px-4 py-3 text-sm text-muted-foreground">Nenhum setor com problema agora.</p>
            )}
            <p className="border-t px-4 py-3 text-sm text-foreground">
              <strong className="font-semibold">Em dia:</strong>{" "}
              <span className="text-muted-foreground">{calm.length > 0 ? calm.map((row) => `${row.label}${row.open > 0 ? ` (${row.open} em aberto)` : " (sem chamados)"}`).join(" · ") : "nenhum setor."}</span>
            </p>
          </div>
        </section>
      )}

      <Fold title="Ver detalhes" hint="fila, fluxo e etapas">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">
              Saldo em aberto ao longo do tempo <Scope>· no período</Scope>
            </h3>
            <BalanceChart data={data.balance} />
            <p className="text-xs text-muted-foreground">
              {(() => {
                const first = data.balance[0]?.open ?? 0;
                return first > total.open ? `Em aberto caiu de ${first} para ${total.open}: saiu mais do que entrou.` : first < total.open ? `Em aberto subiu de ${first} para ${total.open}: entrou mais do que saiu.` : "Em aberto igual ao começo do período.";
              })()}
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">
              Entraram × finalizados <Scope>· no período, por {flow.granularity}</Scope>
            </h3>
            {flowChart ? (
              <FlowChart data={flow.buckets.map((bucket) => ({ label: bucket.label, entered: bucket.entered, finished: bucket.finished }))} granularity={flow.granularity} />
            ) : (
              <p className="text-sm text-muted-foreground">Pouco volume para mostrar tendência: o gráfico aparece a partir de {MIN_FLOW_FOR_CHART} chamados no período.</p>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">
            Onde o fluxo demora <Scope>· no período, horas {unit}</Scope>
          </h3>
          {stages === null ? (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Os registros de tempo estão indisponíveis agora. Os outros blocos seguem atualizados.</p>
          ) : stageData.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Nenhum tempo registrado no período ainda. Os registros completam sozinhos conforme o Colabora é usado.</p>
          ) : (
            <StageChart data={stageData} unit={unit} />
          )}
          {stages !== null && (
            <div className="space-y-1 text-xs text-muted-foreground">
              {bottleneck && (
                <p>
                  Etapa mais lenta da equipe: <strong className="font-medium text-foreground">{bottleneck.label}</strong>, {hoursWithDays(bottleneck.averageS, daySeconds, basis)} em média.
                </p>
              )}
              {requesterStages.length > 0 && <p>A vez do solicitante (não é demora da equipe): {requesterStages.join(", ")}.</p>}
              {topReason && pausedTotal > 0 && (
                <p>
                  Em pausa agora: {pausedTotal}. Motivo mais comum: <strong className="font-medium text-foreground">{topReason.label}</strong> ({topReason.count}).
                </p>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">
            De quem é a vez <Scope>· agora, nos {total.open} em aberto</Scope>
          </h3>
          <dl className="grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3">
            <Mini label="Esperam decisão do gestor" scope="agora" value={String(total.inDecision)} hint="Novo, Em análise, Autorizado e Reavaliação" />
            <Mini label="Com a equipe" scope="agora" value={String(total.inService)} hint="Atribuído, Em andamento e Em pausa" />
            <Mini label="Esperam o solicitante" scope="agora" value={String(total.withRequester)} hint="Aguardando solicitante, Concluído e Não autorizado" />
          </dl>
        </div>
      </Fold>

      <Fold title="Indicadores secundários e como calculamos">
        <dl className="grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3">
          <Mini label="Entraram" scope="no período" value={String(total.entered)} hint={`últimos ${days} dias`} />
          <Mini label="Finalizados" scope="no período" value={String(total.finished)} hint={`últimos ${days} dias`} />
          <Mini
            label="Tempo típico até finalizar"
            scope="no período"
            value={total.leadTimeS === null ? "—" : durationLabel(total.leadTimeS, daySeconds)}
            hint={
              leadDelta === null ? (
                "sem comparação"
              ) : leadDelta === 0 ? (
                `igual a ${days} dias antes`
              ) : (
                <>
                  {leadDelta > 0 ? "▲ +" : "▼ −"}
                  {durationLabel(Math.abs(leadDelta), daySeconds)} vs. {days} dias antes. Sem meta definida, sem julgamento.
                </>
              )
            }
          />
        </dl>
        <ul className="list-disc space-y-1.5 ps-5 text-sm text-muted-foreground">
          <li>
            <strong className="font-medium text-foreground">Prazo vencido:</strong> chamado em atendimento cuja data de entrega já passou. Só conta chamado com responsável.
          </li>
          <li>
            <strong className="font-medium text-foreground">Sem responsável:</strong> chamado aberto que ninguém assumiu. A idade conta desde a abertura.
          </li>
          <li>
            <strong className="font-medium text-foreground">Tempo típico até finalizar:</strong> o valor do meio entre os chamados finalizados no período (a mediana), da abertura até Finalizado, em horas {unit}.
          </li>
          <li>
            <strong className="font-medium text-foreground">Variação:</strong> só aparece onde há histórico. Para vencidos e sem responsável ainda não há registro do período anterior: mostra “sem comparação”.
          </li>
          <li>
            <strong className="font-medium text-foreground">Situação:</strong> Crítico com {thresholds.critOverdue} ou mais vencidos ou chamado sem responsável há mais de {thresholds.critUnassignedDays} dias; Atenção com pelo menos 1 vencido ou 1 sem responsável; Em dia sem nenhum dos dois.
          </li>
          <li>
            <strong className="font-medium text-foreground">Gestor:</strong> quem é gestor do setor no Zammad. Sem ninguém, aparece “Sem gestor definido”.
          </li>
          <li>
            <strong className="font-medium text-foreground">Fora das contas:</strong> chamados de teste e os resolvidos na própria abertura.
          </li>
        </ul>
      </Fold>
    </div>
  );
}

// Visão da direção (só o Diretor Geral): em 10 segundos, se está tudo bem, onde não está, quem resolve e se melhorou.
// Só números agregados: nenhum chamado individual nem solicitante. Filtros na URL: ?periodo=7|30|90&tempo=uteis|corrido.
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
    <ColaboraFrame surfaceKey={surfaceKey} viewer={viewer} active="report" title="Visão da direção" subtitle="Como a instituição está. Só números, nenhum chamado individual.">
      {!result.success ? <BlockedNotice title="Visão da direção" message={result.error.message} /> : <Report data={result.data} link={link} />}
    </ColaboraFrame>
  );
}
