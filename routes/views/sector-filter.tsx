"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@venore/plugin-sdk/ui";
import { visibleItems } from "../../shared/sector-tree";
import { LinkPending } from "../public/link-pending";

export type SectorChipLink = { key: string; label: string; href: string; active: boolean; count?: number };

function Chip({ chip }: { chip: SectorChipLink }) {
  return (
    <Link
      href={chip.href}
      aria-current={chip.active ? "true" : undefined}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        chip.active ? "border-foreground/30 bg-muted font-medium text-foreground" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {chip.label}
      {chip.count !== undefined && chip.count > 0 && <span className="font-normal text-muted-foreground tabular-nums">{chip.count}</span>}
      <LinkPending />
    </Link>
  );
}

// Uma linha de chips: até 4 visíveis e "+N" para o resto (o escolhido sempre aparece). `lead` fica sempre à frente.
function ChipRow({ lead, chips, label }: { lead: SectorChipLink; chips: SectorChipLink[]; label: string }) {
  const [expanded, setExpanded] = useState(false);
  const { shown, hidden } = visibleItems(chips, (chip) => chip.active, expanded);
  const collapsible = expanded || hidden > 0;
  return (
    <nav aria-label={label} className="flex min-w-0 flex-wrap items-center gap-1.5">
      <Chip chip={lead} />
      {shown.map((chip) => (
        <Chip key={chip.key} chip={chip} />
      ))}
      {collapsible && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="inline-flex items-center rounded-full border border-dashed px-3 py-1 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {expanded ? "Recolher" : `+${hidden}`}
        </button>
      )}
    </nav>
  );
}

// Filtro de setores (v1.18.1): os setores principais numa linha (o número diz quantos subsetores têm) e, com um deles
// escolhido, os subsetores dele numa segunda linha. As duas recolhem o excesso em "+N".
export function SectorFilter({ all, areas, sub }: { all: SectorChipLink; areas: SectorChipLink[]; sub: { all: SectorChipLink; chips: SectorChipLink[] } | null }) {
  return (
    <div className="min-w-0 space-y-2">
      <ChipRow lead={all} chips={areas} label="Filtrar por setor" />
      {sub && (
        <div className="border-s-2 ps-3">
          <ChipRow key={sub.all.key} lead={sub.all} chips={sub.chips} label="Filtrar por subsetor" />
        </div>
      )}
    </div>
  );
}
