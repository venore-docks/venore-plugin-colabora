import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@venore/plugin-sdk/ui";
import { getManagerDashboardHandler } from "../../../features/get-manager-dashboard/handler";
import type { AttentionRow, ManagerDashboardData } from "../../../features/get-manager-dashboard/types";
import { elapsedLabel } from "../../../shared/format";
import { DEADLINE_BUCKETS, DEADLINE_LABELS, PERIODS, parseBasis, parsePeriod, type AttentionReason } from "../../../shared/manager-insights";
import { ageTone, hrefWith, parseSectorFilter } from "../../../shared/manager-stats";
import { parseArea, type SectorSelection } from "../../../shared/sector-tree";
import { SectorFilter } from "../sector-filter";
import { sectorFilterLinks } from "../sector-filter-links";
import { surfaceFor, type Surface } from "../../../shared/routes";
import { LinkPending } from "../../public/link-pending";
import { LIST_CLASS } from "../../public/shared";
import { SyncTimersButton } from "../sync-timers-button";
import { DeadlineChart } from "./manager/charts/deadline-chart";
import { FlowChart } from "./manager/charts/flow-chart";
import { LoadChart } from "./manager/charts/load-chart";
import { StageChart } from "./manager/charts/stage-chart";
import { QueueRow } from "./manager/queue-row";
import { NowPanel } from "./manager/now-panel";
import { LiveRefresh } from "../time-budget";
import type { DashboardProps } from "./types";

const MAX_AGENT_ROWS = 8;

const decimal = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: value < 10 ? 1 : 0 });

// "4,2 d" / "5,3 h" na unidade escolhida (dia útil = a jornada do calendário).
function durationLabel(seconds: number, daySeconds: number): string {
  return seconds >= daySeconds ? `${decimal(seconds / daySeconds)} d` : `${decimal(seconds / 3600)} h`;
}

// Um número da faixa: clicável, com uma linha de contexto. A cor fica no contexto que pede ação.
function Stat({ label, value, suffix, hint, hintClass, valueClass, href }: { label: string; value: string | number; suffix?: string; hint: string; hintClass?: string; valueClass?: string; href: string }) {
  return (
    <Link href={href} className="block min-w-0 space-y-0.5 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none">
      <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
        {label}
        <LinkPending />
      </span>
      <span className={cn("block text-2xl font-semibold tracking-tight text-foreground tabular-nums", valueClass)}>
        {value}
        {suffix && <span className="ms-1.5 text-xs font-medium text-muted-foreground">{suffix}</span>}
      </span>
      <span className={cn("block truncate text-xs text-muted-foreground", hintClass)}>{hint}</span>
    </Link>
  );
}

// Um bloco de gráfico: título com a pergunta, uma linha de explicação e, no pé, a leitura em uma frase.
function Panel({ title, description, aside, footer, children }: { title: string; description: string; aside?: React.ReactNode; footer?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4" aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        {aside}
      </div>
      {children}
      {footer && <div className="mt-auto border-t pt-2.5 text-xs text-muted-foreground">{footer}</div>}
    </section>
  );
}

const REASON_SIGNAL: Record<AttentionReason, (row: AttentionRow) => { text: string; tone: "danger" | "warning" | "muted" }> = {
  prazo_vencido: (row) => ({ text: `prazo venceu ${elapsedLabel(row.waitMs)}`, tone: "danger" }),
  sem_responsavel: (row) => ({ text: `sem responsável ${elapsedLabel(row.waitMs)}`, tone: "danger" }),
  decisao: () => ({ text: "aguarda sua decisão", tone: "warning" }),
  pausa_longa: (row) => ({ text: `em pausa ${elapsedLabel(row.waitMs)}`, tone: "warning" }),
  solicitante_respondeu: () => ({ text: "solicitante respondeu", tone: "muted" }),
};

// Início do gestor/admin (v1.18.0): filtros (setor, período), quatro números, quatro gráficos que respondem "a equipe
// está dando conta?", "o que está atrasado?", "onde os chamados param?" e "quem está sobrecarregado?", e a lista do que
// precisa da pessoa, com uma ação por linha. Filtros na URL: ?setor=<grupo> ou ?area=<setor principal>,
// ?periodo=7|30|90&tempo=uteis|corrido.
export async function ManagerDashboard({ surfaceKey, query }: DashboardProps) {
  const result = await getManagerDashboardHandler({
    groupId: parseSectorFilter(query?.setor),
    area: parseArea(query?.area),
    days: parsePeriod(query?.periodo),
    basis: parseBasis(query?.tempo),
  });

  return (
    <section className="space-y-6" aria-label="Gestão da equipe">
      <h2 className="text-lg font-semibold text-foreground">Gestão da equipe</h2>
      {!result.success ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Não foi possível carregar a gestão da equipe agora. {result.error.message}</p>
      ) : (
        <ManagerBody surface={surfaceFor(surfaceKey)} data={result.data} />
      )}
    </section>
  );
}

function ManagerBody({ surface, data }: { surface: Surface; data: ManagerDashboardData }) {
  const { filters, kpis, deadlines, flow, leadTime, stages, loads, attention, history } = data;
  // Fila e Tempos entendem o setor principal inteiro (?area=); a Equipe só um setor exato.
  const setor = filters.selection.groupId;
  const area = filters.selection.area;
  const periodo = filters.days === 30 ? undefined : filters.days;
  const tempo = filters.basis === "uteis" ? undefined : filters.basis;
  const home = (params: { selection?: SectorSelection; periodo?: number; tempo?: string }) => {
    const chosen = params.selection ?? filters.selection;
    return hrefWith(surface.home, {
      setor: chosen.groupId,
      area: chosen.area,
      periodo: "periodo" in params ? params.periodo : periodo,
      tempo: "tempo" in params ? params.tempo : tempo,
    });
  };
  const sectorLinks = sectorFilterLinks(filters.sectors, filters.selection, (selection) => home({ selection }));
  const hasSectors = filters.sectors.length > 1 || filters.sectors.some((node) => node.children.length > 0);
  const unit = filters.basis === "uteis" ? "úteis" : "corridos";

  // Números.
  const oldestTone = kpis.queueOldestMs === null ? "fresh" : ageTone(kpis.queueOldestMs);
  const balance = flow.entered - flow.finished;
  const leadDelta = leadTime.currentS !== null && leadTime.previousS !== null ? leadTime.currentS - leadTime.previousS : null;
  const timersHref = hrefWith(surface.timers, { setor, area, dias: filters.days, tempo });

  // Gráficos.
  const deadlineSlices = DEADLINE_BUCKETS.map((key) => ({ key, label: DEADLINE_LABELS[key], value: deadlines[key], href: hrefWith(surface.queue, { prazo: key, setor, area }) }));
  const stageData = (stages ?? []).map((bar) => ({ label: bar.label, hours: Math.round((bar.averageS / 3600) * 10) / 10, tickets: bar.tickets, turn: bar.turn, bottleneck: bar.bottleneck }));
  const bottleneck = (stages ?? []).find((bar) => bar.bottleneck);
  const shownLoads = loads.busy.slice(0, MAX_AGENT_ROWS);
  const loadData = shownLoads.map((row) => ({ name: row.name, href: surface.teamAgent(row.id), ...row.segments }));
  const weeksAhead = flow.buckets.filter((bucket) => bucket.entered > bucket.finished).length;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        {hasSectors ? <SectorFilter all={sectorLinks.all} areas={sectorLinks.areas} sub={sectorLinks.sub} /> : <span />}
        <nav aria-label="Período" className="inline-flex overflow-hidden rounded-md border bg-card text-xs">
          {PERIODS.map((days) => (
            <Link
              key={days}
              href={home({ periodo: days === 30 ? undefined : days })}
              aria-current={days === filters.days ? "true" : undefined}
              className={cn(
                "border-s px-3 py-1.5 transition-colors first:border-s-0 focus-visible:bg-muted focus-visible:outline-none",
                days === filters.days ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {days} dias
            </Link>
          ))}
        </nav>
      </div>

      {/* Tempo real (v1.19.0): o que cada agente faz agora; os relógios contam na tela e os dados voltam a cada 60 s. */}
      <LiveRefresh />
      <NowPanel
        members={data.now}
        calendar={data.calendar}
        measuredAt={data.measuredAt}
        agentHref={Object.fromEntries(data.now.map((member) => [member.id, surface.teamAgent(member.id)]))}
        ticketHref={Object.fromEntries(data.now.flatMap((member) => (member.current ? [[member.current.id, surface.detail(member.current.id)]] : [])))}
      />

      <div className="grid grid-cols-1 divide-y overflow-hidden rounded-lg border bg-card lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <Stat
          label="Aguardando decisão"
          value={kpis.queue}
          hint={kpis.queueOldestMs === null ? "nada esperando você" : `mais antigo ${elapsedLabel(kpis.queueOldestMs)}`}
          hintClass={oldestTone === "stale" ? "font-medium text-destructive" : oldestTone === "aging" ? "text-warning" : undefined}
          href={hrefWith(surface.queue, { setor, area })}
        />
        <Stat
          label="Prazo vencido"
          value={deadlines.vencido}
          valueClass={deadlines.vencido > 0 ? "text-destructive" : undefined}
          hint={deadlines.em_breve > 0 ? `mais ${deadlines.em_breve} vence${deadlines.em_breve === 1 ? "" : "m"} em até 2 dias úteis` : "nada vence nos próximos 2 dias úteis"}
          hintClass={deadlines.em_breve > 0 ? "text-warning" : undefined}
          href={hrefWith(surface.queue, { prazo: "vencido", setor, area })}
        />
        <Stat
          label="Entraram × finalizados"
          value={flow.entered}
          suffix={`× ${flow.finished}`}
          hint={balance > 0 ? `a fila cresceu ${balance} em ${filters.days} dias` : balance < 0 ? `a fila diminuiu ${-balance} em ${filters.days} dias` : `empate em ${filters.days} dias`}
          hintClass={balance > 0 ? "text-warning" : undefined}
          href={hrefWith(surface.queue, { etapa: "finalizado", setor, area })}
        />
        <Stat
          label="Tempo até finalizar"
          value={leadTime.currentS === null ? "—" : durationLabel(leadTime.currentS, leadTime.daySeconds)}
          suffix={leadTime.currentS === null ? undefined : unit}
          hint={
            leadTime.currentS === null
              ? "nenhum finalizado no período"
              : leadDelta === null || leadDelta === 0
                ? `mediana de ${leadTime.finished} ${leadTime.finished === 1 ? "chamado" : "chamados"}`
                : `mediana · ${leadDelta < 0 ? "−" : "+"}${durationLabel(Math.abs(leadDelta), leadTime.daySeconds)} vs. ${filters.days} dias antes`
          }
          hintClass={leadDelta !== null && leadDelta > 0 ? "text-warning" : undefined}
          href={timersHref}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <Panel
            title="A equipe está dando conta?"
            description={`Chamados que entraram e que foram finalizados, por ${flow.granularity}`}
            footer={
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p>
                  {flow.entered + flow.finished === 0
                    ? "Nada entrou nem foi finalizado no período."
                    : `Entrou mais do que saiu em ${weeksAhead} de ${flow.buckets.length} ${flow.granularity === "semana" ? "semanas" : "dias"}.`}{" "}
                  <strong className="font-medium text-foreground">Em aberto agora: {flow.openNow}</strong>
                </p>
                {history.available && history.pending > 0 && <SyncTimersButton groupId={setor} pending={history.pending} />}
              </div>
            }
          >
            <FlowChart data={flow.buckets.map((bucket) => ({ label: bucket.label, entered: bucket.entered, finished: bucket.finished }))} granularity={flow.granularity} />
          </Panel>
        </div>
        <div className="lg:col-span-2">
          <Panel
            title="O que está atrasado?"
            description="Prazo de entrega dos chamados em atendimento"
            footer={deadlines.sem_prazo > 0 ? `${deadlines.sem_prazo} em atendimento sem prazo definido.` : "Todos os chamados em atendimento têm prazo."}
          >
            <DeadlineChart slices={deadlineSlices} total={deadlines.tracked} />
          </Panel>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Onde os chamados param?"
          description={`Tempo médio em cada etapa, horas ${unit}`}
          aside={
            <nav aria-label="Tipo de tempo" className="flex gap-2 text-xs">
              <Link href={home({ tempo: undefined })} aria-current={filters.basis === "uteis" ? "true" : undefined} className={cn("hover:underline", filters.basis === "uteis" ? "font-medium text-foreground" : "text-muted-foreground")}>
                Úteis
              </Link>
              <Link href={home({ tempo: "corrido" })} aria-current={filters.basis === "corrido" ? "true" : undefined} className={cn("hover:underline", filters.basis === "corrido" ? "font-medium text-foreground" : "text-muted-foreground")}>
                Corrido
              </Link>
            </nav>
          }
          footer={
            stages === null ? undefined : bottleneck ? (
              <p>
                Gargalo da equipe: <strong className="font-medium text-foreground">{bottleneck.label}</strong>, {decimal(bottleneck.averageS / 3600)} h em média. Em cinza claro, a vez do solicitante.
              </p>
            ) : (
              "Em cinza claro, as etapas em que a vez é do solicitante."
            )
          }
        >
          {stages === null ? (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Os registros de tempo estão indisponíveis agora. Os outros blocos seguem atualizados.</p>
          ) : stageData.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Nenhum tempo registrado no período ainda. Os registros completam sozinhos conforme você usa o Colabora.</p>
          ) : (
            <StageChart data={stageData} href={timersHref} unit={unit} />
          )}
        </Panel>

        <Panel
          title="Quem está sobrecarregado?"
          description="Chamados abertos de cada agente, pelo estado"
          footer={
            <p className="flex flex-wrap items-center gap-x-1.5">
              {loads.idle.length > 0 && (
                <>
                  <strong className="font-medium text-foreground">
                    {loads.idle.length} sem chamado:
                  </strong>
                  <span>
                    {loads.idle.slice(0, 4).map((person) => person.name.split(/\s+/)[0]).join(", ")}
                    {loads.idle.length > 4 ? ` +${loads.idle.length - 4}` : ""}.
                  </span>
                </>
              )}
              <span>Média da equipe: {decimal(loads.average)} (linha tracejada).</span>
              {loads.busy.length > shownLoads.length && (
                <Link href={hrefWith(surface.team, { setor })} className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline">
                  Ver toda a equipe
                  <ChevronRight className="size-3.5 rtl:rotate-180" aria-hidden />
                </Link>
              )}
            </p>
          }
        >
          {loadData.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Ninguém da equipe tem chamado aberto agora.</p>
          ) : (
            <LoadChart data={loadData} average={loads.average} />
          )}
        </Panel>
      </div>

      <div className="min-w-0 space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-semibold text-foreground">Precisa de você</h3>
          {attention.total > attention.items.length && (
            <Link href={hrefWith(surface.queue, { setor, area })} className="text-sm font-medium text-primary hover:underline">
              Ver na Fila ({attention.total})
            </Link>
          )}
        </div>
        {attention.items.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Nada esperando você agora: sem atraso, sem decisão pendente, ninguém sem responsável.</p>
        ) : (
          <ul className={LIST_CLASS}>
            {attention.items.map((ticket) => (
              <QueueRow
                key={ticket.id}
                ticket={ticket}
                href={surface.detail(ticket.id)}
                options={data.allocation.byGroup[ticket.groupId] ?? []}
                suggestedId={data.allocation.suggestedByGroup[ticket.groupId] ?? null}
                flowStateIds={data.flowStateIds}
                signal={REASON_SIGNAL[ticket.reason](ticket)}
                calendar={data.calendar}
              />
            ))}
          </ul>
        )}
        {!history.available && <p className="text-xs text-muted-foreground">Os registros de tempo estão indisponíveis agora: entraram × finalizados usa só a leitura do Zammad.</p>}
      </div>
    </>
  );
}
