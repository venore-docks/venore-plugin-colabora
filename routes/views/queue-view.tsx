import Link from "next/link";
import { Check, Layers, Tag } from "lucide-react";
import { EmptyState, cn } from "@venore/plugin-sdk/ui";
import { getQueueBoardHandler } from "../../features/get-manager-dashboard/handler";
import type { QueueRow as QueueRowData, QueueBoardData } from "../../features/get-manager-dashboard/types";
import { hrefWith, parseQueueSort, parseSectorFilter, sortQueue, type QueueSort } from "../../shared/manager-stats";
import { OPEN_STAGES, OPEN_TAB, QUEUE_BUCKETS, STAGES, STAGE_GROUPS, bucketParam, parseBucket, pendingDecisions, type QueueBucket, type StageBucket } from "../../shared/queue-buckets";
import { describeTags } from "../../shared/tag-labels";
import { DEADLINE_LABELS, parseDeadlineFilter } from "../../shared/manager-insights";
import { normalizeSelection, parseArea, selectedGroupIds } from "../../shared/sector-tree";
import { SectorFilter } from "./sector-filter";
import { sectorFilterLinks } from "./sector-filter-links";
import { FLOW_BADGE, FLOW_EDGE } from "../public/palette";
import { LiveRefresh } from "./time-budget";
import { surfaceFor, type SurfaceKey, type Surface } from "../../shared/routes";
import { BlockedNotice, LIST_CLASS } from "../public/shared";
import { enterSurface } from "./context";
import { QueueRow } from "./dashboards/manager/queue-row";
import { ColaboraFrame } from "./frame";
import type { ViewQuery } from "./query";
import { LinkPending } from "../public/link-pending";
import { StageNav, type StageNavEntry, type StageNavGroup } from "./stage-nav";

// Linhas por vez nas abas de etapa (o resto vem em "Mostrar mais", ?mais=<total>): menos HTML para o navegador.
const PAGE_SIZE = 25;
const MAX_LIMIT = 500;

function parseLimit(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > PAGE_SIZE ? Math.min(parsed, MAX_LIMIT) : PAGE_SIZE;
}

// Abas em que "nada aqui" quer dizer "fila zerada" (as que pedem decisão do gestor).
const PENDING_BUCKETS: QueueBucket[] = ["novo", "analise", "reavaliacao", "autorizado"];

const SORTS: { key: QueueSort; label: string }[] = [
  { key: "idade", label: "Mais antigos" },
  { key: "prioridade", label: "Prioridade" },
  { key: "prazo", label: "Prazo estourando" },
];

// Filtro secundário (setor), mais discreto que as abas de etapa.
function SectorChip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        "inline-flex items-center rounded-full border px-3 py-1 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        active ? "border-foreground/40 bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {children}
      <LinkPending className="ms-1.5" />
    </Link>
  );
}

function SortLinks({ surface, params, sort }: { surface: Surface; params: Record<string, string | number | undefined>; sort: QueueSort }) {
  return (
    <div className="flex items-center gap-1.5 text-sm" role="group" aria-label="Ordenar por">
      <span className="text-muted-foreground">Ordenar:</span>
      {SORTS.map((option) => (
        <Link
          key={option.key}
          href={hrefWith(surface.queue, { ...params, ordem: option.key === "idade" ? undefined : option.key })}
          aria-current={option.key === sort ? "true" : undefined}
          className={cn(
            "rounded-full px-2.5 py-1 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            option.key === sort ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
          <LinkPending className="ms-1" />
        </Link>
      ))}
    </div>
  );
}

// "Em aberto": todos os chamados abertos, uma seção por etapa, na ordem do fluxo. Cada seção tem a cor da etapa (bolinha
// no subtítulo e faixa na borda da lista), o total e, se houver mais linhas do que cabem, o atalho para a aba da etapa.
function OpenOverview({
  data,
  surface,
  sectorParams,
  ordem,
  nothingOpen,
}: {
  data: QueueBoardData;
  surface: Surface;
  // Setor escolhido (?setor= exato ou ?area= principal inteiro); vazio = todos.
  sectorParams: { setor?: number; area?: string };
  ordem: QueueSort | undefined;
  nothingOpen: boolean;
}) {
  const { items, allocation, filteredCounts, flowStateIds } = data;
  if (nothingOpen) {
    return (
      <EmptyState
        icon={<Layers className="size-6" />}
        title="Nenhum chamado aberto"
        description={sectorParams.setor !== undefined || sectorParams.area !== undefined ? "Nenhum chamado aberto neste setor." : "Não há chamados abertos nos seus setores agora."}
        action={
          sectorParams.setor !== undefined || sectorParams.area !== undefined ? (
            <Link href={hrefWith(surface.queue, { ordem })} className="text-sm font-medium text-primary hover:underline">
              Limpar filtro
            </Link>
          ) : undefined
        }
      />
    );
  }
  return (
    <div className="space-y-6">
      {OPEN_STAGES.map((stage) => {
        const rows = items.filter((row) => row.bucket === stage.key);
        const total = filteredCounts[stage.key];
        if (total === 0) return null;
        const id = `etapa-${stage.key}`;
        return (
          <section key={stage.key} aria-labelledby={id} className="space-y-2">
            <header className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", FLOW_BADGE[stage.color].dot)} />
              <h3 id={id} className="text-sm font-semibold text-foreground">
                {stage.label}
              </h3>
              <span className="text-sm text-muted-foreground tabular-nums">{total}</span>
              <span className="text-xs text-muted-foreground">· {stage.hint}</span>
            </header>
            <ul className={cn(LIST_CLASS, FLOW_EDGE[stage.color])}>
              {rows.map((ticket) => (
                <QueueRow
                  key={ticket.id}
                  ticket={ticket}
                  href={surface.detail(ticket.number)}
                  options={allocation.byGroup[ticket.groupId] ?? []}
                  suggestedId={allocation.suggestedByGroup[ticket.groupId] ?? null}
                  flowStateIds={flowStateIds}
                  calendar={data.calendar}
                />
              ))}
            </ul>
            {total > rows.length && (
              <Link
                href={hrefWith(surface.queue, { etapa: bucketParam(stage.key), ...sectorParams, ordem })}
                className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                Ver todos os {total} em {stage.label}
                <LinkPending />
              </Link>
            )}
          </section>
        );
      })}
    </div>
  );
}

// Fila do gestor. A aba inicial, "Em aberto", mostra TODOS os chamados abertos agrupados por etapa; as demais abas são
// uma etapa cada (Novo … Finalizado — ver shared/queue-buckets.ts), nos setores do gestor/admin. Cada linha traz a
// decisão da etapa (analisar, autorizar, não autorizar, atribuir). O agente comum NÃO vê a fila.
// Filtros por URL: ?etapa=<etapa>&setor=<id do grupo>&ordem=idade|prioridade&tag=<tag>&mais=<linhas>&prazo=<faixa>
// (prazo: vem dos gráficos do Início; vale em "Em aberto").
export async function QueueView({ surfaceKey, query }: { surfaceKey: SurfaceKey; query?: ViewQuery }) {
  const surface = surfaceFor(surfaceKey);
  const entered = await enterSurface(surface.queue);
  if (!entered.ok) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={null} active="queue" title="Fila">
        <BlockedNotice title="Fila" message={entered.message} />
      </ColaboraFrame>
    );
  }
  const { viewer } = entered;
  if (!viewer.isSupervisor) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={viewer} active="home" title="Fila">
        <BlockedNotice title="Área do gestor" message="A fila de chamados sem responsável é do gestor." />
      </ColaboraFrame>
    );
  }

  const sectorId = parseSectorFilter(query?.setor);
  const area = parseArea(query?.area);
  const sort = parseQueueSort(query?.ordem);
  const tagFilter = query?.tag?.trim() || undefined;
  const limit = parseLimit(query?.mais);
  const requested = parseBucket(query?.etapa) ?? OPEN_TAB;
  const deadline = requested === OPEN_TAB ? parseDeadlineFilter(query?.prazo) : undefined;
  // Só a aba pedida é completada (solicitante e, nas etapas, tags). Em "Em aberto" o setor e a ordem valem no servidor.
  const result = await getQueueBoardHandler({
    bucket: requested,
    groupId: requested === OPEN_TAB ? sectorId : undefined,
    area: requested === OPEN_TAB ? area : undefined,
    sort,
    deadline,
  });
  const prazo = deadline;
  const ordem = sort === "idade" ? undefined : sort;

  return (
    <ColaboraFrame
      surfaceKey={surfaceKey}
      viewer={viewer}
      active="queue"
      title="Fila"
      subtitle="Os pedidos dos seus setores, por etapa: analise, autorize e atribua a um agente."
      counts={result.success ? { queue: pendingDecisions(result.data.counts) } : undefined}
    >
      {/* Tempo real (v1.19.0): os relógios contam na tela; os dados voltam a cada 60 s com a aba visível. */}
      <LiveRefresh />
      {!result.success ? (
        <BlockedNotice title="Fila" message={result.error.message} />
      ) : (
        (() => {
          const { items, counts, uncounted, bucket, sectors, sectorTree } = result.data;
          // Setor escolhido: um grupo exato ou um setor principal inteiro (shared/sector-tree.ts).
          const selection = normalizeSelection(sectorTree, { groupId: sectorId, area });
          // Setor que não aparece nesta aba continua valendo (a lista fica vazia), como antes.
          const chosen = selectedGroupIds(sectorTree, selection) ?? (sectorId !== undefined ? [sectorId] : area !== undefined ? [] : null);
          const sectorParams = { setor: selection.groupId ?? (selection.area === undefined ? sectorId : undefined), area: selection.area ?? (selection.groupId === undefined && sectorId === undefined ? area : undefined) };
          const chipCount = new Map(sectors.map((chip) => [chip.id, chip.count]));
          const countOf = (ids: number[]) => ids.reduce((sum, id) => sum + (chipCount.get(id) ?? 0), 0);
          const isOverview = bucket === OPEN_TAB;
          const bucketInfo = QUEUE_BUCKETS.find((entry) => entry.key === bucket);
          const nothingPending = pendingDecisions(counts) === 0;
          // Etapas: tags presentes na aba (com quantos chamados cada), na ordem de atenção (fluxo primeiro).
          const tagCount = new Map<string, number>();
          if (!isOverview) for (const item of items) for (const name of new Set(item.tags)) tagCount.set(name, (tagCount.get(name) ?? 0) + 1);
          const tagOptions = describeTags([...tagCount.keys()]);
          const tag = tagFilter && tagCount.has(tagFilter) ? tagFilter : undefined;
          const filtered: QueueRowData[] = isOverview
            ? items
            : items.filter((item) => (chosen === null || chosen.includes(item.groupId)) && (tag === undefined || item.tags.includes(tag)));
          const sorted = isOverview ? filtered : sortQueue(filtered, sort);
          const filteredBy = chosen !== null || tag !== undefined;
          const etapa = bucketParam(bucket);
          const openTotal = result.data.filteredCounts.abertos;
          // Navegação por etapa: "Em aberto" no topo e os grupos (de quem é a vez). A contagem de "Finalizado" não é
          // lida na primeira tela; "Outros estados" só aparece com chamado.
          const stageEntry = (key: StageBucket): StageNavEntry | null => {
            const info = QUEUE_BUCKETS.find((candidate) => candidate.key === key);
            const stage = STAGES.find((candidate) => candidate.key === key);
            if (!info || !stage) return null;
            const count = uncounted.includes(key) ? null : counts[key];
            if (key === "outros" && !count && bucket !== key) return null;
            return {
              key,
              label: info.label,
              count,
              href: hrefWith(surface.queue, { etapa: bucketParam(key), ordem }),
              dot: FLOW_BADGE[stage.color].dot,
              note: count === null ? "recentes" : undefined,
            };
          };
          const navAll: StageNavEntry = { key: OPEN_TAB, label: "Em aberto", count: counts.abertos, href: hrefWith(surface.queue, { ordem }), dot: null };
          const navGroups: StageNavGroup[] = STAGE_GROUPS.map((group) => ({
            label: group.label,
            entries: group.keys.flatMap((key) => stageEntry(key) ?? []),
          })).filter((group) => group.entries.length > 0);
          return (
            <div className="md:grid md:grid-cols-[13.5rem_minmax(0,1fr)] md:items-start md:gap-6">
              <StageNav all={navAll} groups={navGroups} activeKey={bucket} decisionCount={pendingDecisions(counts)} />
              <div className="mt-5 min-w-0 space-y-5 md:mt-0">
              <div className="space-y-3">
                {bucketInfo && <p className="text-sm text-muted-foreground">{bucketInfo.hint}</p>}
                {(sectorTree.length > 1 || sectorTree.some((node) => node.children.length > 0)) &&
                  (() => {
                    const links = sectorFilterLinks(
                      sectorTree,
                      selection,
                      (next) => hrefWith(surface.queue, { etapa: isOverview ? undefined : etapa, setor: next.groupId, area: next.area, tag, ordem, prazo }),
                      countOf,
                    );
                    return <SectorFilter all={links.all} areas={links.areas} sub={links.sub} />;
                  })()}
                {prazo && (
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span className="inline-flex items-center gap-1.5 rounded-md border bg-muted px-2.5 py-1 font-medium text-foreground">{DEADLINE_LABELS[prazo]}</span>
                    <span className="text-muted-foreground">só os chamados em atendimento</span>
                    <Link href={hrefWith(surface.queue, { ...sectorParams, ordem })} className="font-medium text-primary hover:underline">
                      Limpar
                    </Link>
                  </p>
                )}
                {tagOptions.length > 0 && (
                  <nav aria-label="Filtrar por tag" className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Tag className="size-3" aria-hidden />
                      Tags:
                    </span>
                    <SectorChip href={hrefWith(surface.queue, { etapa, ...sectorParams, ordem })} active={tag === undefined}>
                      Todas
                    </SectorChip>
                    {tagOptions.map((option) => (
                      <SectorChip key={option.name} href={hrefWith(surface.queue, { etapa, ...sectorParams, tag: option.name, ordem })} active={option.name === tag}>
                        <span aria-hidden className={cn("me-1.5 size-1.5 rounded-full", FLOW_BADGE[option.color].dot)} />
                        {option.label} · {tagCount.get(option.name)}
                      </SectorChip>
                    ))}
                  </nav>
                )}
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <p className="text-sm text-muted-foreground" aria-live="polite">
                    {isOverview
                      ? `${openTotal} ${openTotal === 1 ? "chamado aberto" : "chamados abertos"}`
                      : filteredBy
                        ? `${sorted.length} de ${items.length} ${items.length === 1 ? "chamado" : "chamados"}`
                        : `${items.length} ${items.length === 1 ? "chamado" : "chamados"}`}
                  </p>
                  <SortLinks surface={surface} params={{ etapa: isOverview ? undefined : etapa, ...sectorParams, tag, prazo }} sort={sort} />
                </div>
              </div>

              {isOverview ? (
                <OpenOverview data={result.data} surface={surface} sectorParams={sectorParams} ordem={ordem} nothingOpen={openTotal === 0} />
              ) : sorted.length === 0 && !filteredBy && nothingPending && PENDING_BUCKETS.includes(bucket) ? (
                <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-10 text-center">
                  <span className="grid size-12 place-items-center rounded-full bg-success/15 text-success">
                    <Check className="size-6" aria-hidden />
                  </span>
                  <p className="text-base font-semibold text-foreground">Fila zerada</p>
                  <p className="text-sm text-muted-foreground">Nenhum pedido esperando decisão nos seus setores.</p>
                </div>
              ) : sorted.length === 0 ? (
                <EmptyState
                  icon={<Layers className="size-6" />}
                  title={`Nada em “${bucketInfo?.label ?? "esta etapa"}”`}
                  description={filteredBy ? "Nenhum chamado com esses filtros nesta etapa." : "Nenhum chamado nesta etapa agora."}
                  action={
                    filteredBy ? (
                      <Link href={hrefWith(surface.queue, { etapa, ordem })} className="text-sm font-medium text-primary hover:underline">
                        Limpar filtros
                      </Link>
                    ) : undefined
                  }
                />
              ) : (
                <>
                  <ul className={LIST_CLASS}>
                    {sorted.slice(0, limit).map((ticket) => (
                      <QueueRow
                        key={ticket.id}
                        ticket={ticket}
                        href={surface.detail(ticket.number)}
                        options={result.data.allocation.byGroup[ticket.groupId] ?? []}
                        suggestedId={result.data.allocation.suggestedByGroup[ticket.groupId] ?? null}
                        flowStateIds={result.data.flowStateIds}
                        calendar={result.data.calendar}
                      />
                    ))}
                  </ul>
                  {sorted.length > limit && (
                    <div className="flex justify-center">
                      <Link
                        href={hrefWith(surface.queue, { etapa, ...sectorParams, tag, ordem, mais: limit + PAGE_SIZE })}
                        scroll={false}
                        className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        Mostrar mais ({sorted.length - limit} {sorted.length - limit === 1 ? "restante" : "restantes"})
                        <LinkPending />
                      </Link>
                    </div>
                  )}
                </>
              )}
              </div>
            </div>
          );
        })()
      )}
    </ColaboraFrame>
  );
}
