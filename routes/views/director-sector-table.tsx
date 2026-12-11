"use client";

import { useState } from "react";
import { ArrowDown, ChevronRight } from "lucide-react";
import { cn } from "@venore/plugin-sdk/ui";
import { durationLabel, elapsedLabel } from "../../shared/format";
import { describeState } from "../../shared/ticket-state";
import { StateBadge } from "../public/shared";
import { sortSectorRows, type SectorReportRow, type SectorSortKey, type SectorTicketLine } from "../../shared/sector-report";

// Tabela "Por setor" da Visão da direção: todos os setores, uma linha cada, ordenável pela coluna. A seta abre os
// subsetores na própria tabela. Só números agregados (nenhum chamado, nenhum solicitante).
const GRID = "grid grid-cols-3 gap-x-4 gap-y-2 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.5fr)_7rem_6rem_5rem_5.5rem_8rem] md:items-center";

const COLUMNS: { key: SectorSortKey; label: string; end?: boolean }[] = [
  { key: "label", label: "Setor" },
  { key: "open", label: "Em aberto" },
  { key: "unassigned", label: "Sem responsável", end: true },
  { key: "overdue", label: "Prazo vencido", end: true },
  { key: "entered", label: "Entraram", end: true },
  { key: "finished", label: "Finalizados", end: true },
  { key: "leadTimeS", label: "Tempo até finalizar", end: true },
];

function Count({ label, value, alert, className }: { label: string; value: number; alert?: boolean; className?: string }) {
  return (
    <div className={cn("min-w-0 md:text-end", className)}>
      <span className="block text-xs text-muted-foreground md:hidden">{label}</span>
      <span className={cn("text-sm tabular-nums", value === 0 ? "text-muted-foreground" : alert ? "font-semibold text-destructive" : "text-foreground")}>{value}</span>
    </div>
  );
}

function Row({ row, max, daySeconds, managers, child, toggle }: { row: SectorReportRow; max: number; daySeconds: number; managers?: string[]; child?: boolean; toggle?: React.ReactNode }) {
  const assigned = Math.max(0, row.open - row.unassigned);
  const share = (value: number) => `${max > 0 ? (value / max) * 100 : 0}%`;
  return (
    <div className={cn(GRID, "px-4 py-3", child && "bg-muted/40 py-2 ps-12")}>
      <div className="col-span-3 flex min-w-0 items-center gap-2 md:col-span-1">
        {toggle}
        <div className="min-w-0">
          <p className={cn("truncate text-sm text-foreground", !child && "font-semibold")}>{row.label}</p>
          {managers && <p className="truncate text-xs text-muted-foreground">{managers.length === 0 ? "Sem gestor definido" : managers.length === 1 ? managers[0] : `${managers[0]} e mais ${managers.length - 1}`}</p>}
        </div>
      </div>
      <div className="col-span-3 flex items-center gap-3 md:col-span-1" title={`${assigned} com responsável, ${row.unassigned} sem responsável`}>
        <div className="flex h-2.5 min-w-0 flex-1 gap-0.5" aria-hidden="true">
          {assigned > 0 && <span className="h-full rounded-sm bg-primary" style={{ width: share(assigned) }} />}
          {row.unassigned > 0 && <span className="h-full rounded-sm bg-primary/30" style={{ width: share(row.unassigned) }} />}
        </div>
        <span className="w-8 shrink-0 text-end text-sm font-semibold tabular-nums text-foreground">{row.open}</span>
      </div>
      <Count label="Sem responsável" value={row.unassigned} />
      <Count label="Prazo vencido" value={row.overdue} alert />
      <Count label="Entraram" value={row.entered} className="hidden md:block" />
      <Count label="Finalizados" value={row.finished} className="hidden md:block" />
      <div className="min-w-0 md:text-end">
        <span className="block text-xs text-muted-foreground md:hidden">Tempo até finalizar</span>
        <span className="text-sm tabular-nums text-foreground">{row.leadTimeS === null ? "—" : durationLabel(row.leadTimeS, daySeconds)}</span>
      </div>
    </div>
  );
}

// Os chamados em aberto do setor: número, título, onde está, com quem e há quanto tempo. Nunca o solicitante.
function TicketList({ lines, total }: { lines: SectorTicketLine[]; total: number }) {
  return (
    <div className="border-t px-4 py-3 ps-12">
      <p className="mb-2 text-xs font-semibold text-foreground">
        Chamados em aberto
        <span className="ms-1 font-normal text-muted-foreground">{total > lines.length ? `(${lines.length} mais urgentes de ${total})` : `(${total})`}</span>
      </p>
      <ul className="divide-y rounded-md border bg-card">
        {lines.map((line) => (
          <li key={line.id} className="px-3 py-2">
            <p className="flex min-w-0 items-baseline gap-2 text-sm">
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">#{line.number}</span>
              <span className="min-w-0 truncate text-foreground">{line.title}</span>
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <StateBadge label={describeState(line.state).label} tone={describeState(line.state).tone} color={describeState(line.state).color} />
              {line.stateAgeS !== null && <span>{elapsedLabel(line.stateAgeS * 1000)} neste estado</span>}
              <span>· {line.group}</span>
              <span>· {line.ownerName ?? "Sem responsável"}</span>
              <span>· aberto {elapsedLabel(line.ageS * 1000)}</span>
              {line.overdue && <span className="font-semibold text-destructive">· Prazo vencido</span>}
              {line.dueSoon && !line.overdue && <span>· Prazo vence em breve</span>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DirectorSectorTable({ rows, childrenOf, managers, ticketsOf, daySeconds }: { rows: SectorReportRow[]; childrenOf: Record<string, SectorReportRow[]>; managers: Record<string, string[]>; ticketsOf: Record<string, { lines: SectorTicketLine[]; total: number }>; daySeconds: number }) {
  const [sortKey, setSortKey] = useState<SectorSortKey>("open");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const max = Math.max(1, ...rows.map((row) => row.open));
  const sorted = sortSectorRows(rows, sortKey);

  function toggle(key: string) {
    setOpen((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <div>
      <div className={cn(GRID, "hidden border-b px-4 pb-2 md:grid")}>
        {COLUMNS.map((column) => (
          <button
            key={column.key}
            type="button"
            onClick={() => setSortKey(column.key)}
            aria-pressed={sortKey === column.key}
            className={cn(
              "inline-flex items-center gap-1 text-xs whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              column.end && "justify-end",
              sortKey === column.key ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {column.label}
            {sortKey === column.key && <ArrowDown className="size-3" aria-hidden />}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 px-4 pb-2 text-xs text-muted-foreground md:hidden">
        Ordenar por
        <select value={sortKey} onChange={(event) => setSortKey(event.target.value as SectorSortKey)} className="rounded-md border bg-card px-2 py-1 text-sm text-foreground">
          {COLUMNS.map((column) => (
            <option key={column.key} value={column.key}>
              {column.label}
            </option>
          ))}
        </select>
      </label>
      <ul className="divide-y">
        {sorted.map((row) => {
          const kids = (childrenOf[row.key] ?? []).filter((kid) => kid.open > 0 || kid.entered > 0 || kid.finished > 0);
          const list = ticketsOf[row.key];
          const expanded = open.has(row.key);
          return (
            <li key={row.key}>
              <Row
                row={row}
                max={max}
                daySeconds={daySeconds}
                managers={managers[row.key] ?? []}
                toggle={
                  kids.length > 0 || list ? (
                    <button type="button" onClick={() => toggle(row.key)} aria-expanded={expanded} aria-label={`Subsetores e chamados de ${row.label}`} className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                      <ChevronRight className={cn("size-4 transition-transform rtl:rotate-180", expanded && "rotate-90 rtl:rotate-90")} aria-hidden />
                    </button>
                  ) : (
                    <span className="size-6 shrink-0" aria-hidden />
                  )
                }
              />
              {expanded && kids.length > 0 && (
                <ul className="divide-y border-t">
                  {sortSectorRows(kids, sortKey).map((kid) => (
                    <li key={kid.key}>
                      <Row row={kid} max={max} daySeconds={daySeconds} child />
                    </li>
                  ))}
                </ul>
              )}
              {expanded && list && <TicketList lines={list.lines} total={list.total} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
