"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@venore/plugin-sdk/ui";
import { elapsedLabel } from "../../shared/format";
import type { PausedSector } from "../../features/get-director-report/types";
import { Panel } from "./director-panel";

function Chevron({ open }: { open: boolean }) {
  return <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform rtl:rotate-180", open && "rotate-90 rtl:rotate-90")} aria-hidden />;
}

// Chamados em pausa agora, por setor. Clicar no setor abre os chamados; clicar no chamado mostra o motivo da pausa.
export function DirectorPauses({ pauses, reasonsKnown }: { pauses: PausedSector[]; reasonsKnown: boolean }) {
  const [openSector, setOpenSector] = useState<string | null>(null);
  const [openTicket, setOpenTicket] = useState<number | null>(null);
  const total = pauses.reduce((sum, sector) => sum + sector.count, 0);

  return (
    <Panel title="Em pausa agora" hint={total === 0 ? undefined : `${total} ${total === 1 ? "chamado" : "chamados"}. Clique no setor para ver os chamados e no chamado para ver o motivo.`}>
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum chamado em pausa.</p>
      ) : (
        <ul className="divide-y">
          {pauses.map((sector) => {
            const expanded = openSector === sector.key;
            return (
              <li key={sector.key}>
                <button
                  type="button"
                  onClick={() => {
                    setOpenSector(expanded ? null : sector.key);
                    setOpenTicket(null);
                  }}
                  aria-expanded={expanded}
                  className="flex w-full items-center gap-2 rounded-md py-2 text-start focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Chevron open={expanded} />
                  <span className="min-w-0 flex-1 truncate text-sm text-foreground">{sector.label}</span>
                  <span className="text-sm font-semibold tabular-nums text-foreground">{sector.count}</span>
                </button>
                {expanded && (
                  <div className="pb-3 ps-6">
                    {reasonsKnown && <p className="mb-2 text-xs text-muted-foreground">{sector.reasons.map((reason) => `${reason.label} (${reason.count})`).join(" · ")}</p>}
                    <ul className="space-y-1">
                      {sector.tickets.map((ticket) => {
                        const detail = openTicket === ticket.id;
                        return (
                          <li key={ticket.id} className="rounded-md border">
                            <button type="button" onClick={() => setOpenTicket(detail ? null : ticket.id)} aria-expanded={detail} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                              <Chevron open={detail} />
                              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">#{ticket.number}</span>
                              <span className="min-w-0 flex-1 truncate text-sm text-foreground">{ticket.title}</span>
                            </button>
                            {detail && (
                              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-t bg-muted/40 px-3 py-2 text-xs">
                                <dt className="text-muted-foreground">Motivo da pausa</dt>
                                <dd className="font-semibold text-foreground">{reasonsKnown ? ticket.reasonLabel : "Indisponível agora"}</dd>
                                <dt className="text-muted-foreground">Em pausa</dt>
                                <dd className="text-foreground">{ticket.sinceS === null ? "Sem registro de quando começou" : elapsedLabel(ticket.sinceS * 1000)}</dd>
                                <dt className="text-muted-foreground">Responsável</dt>
                                <dd className="text-foreground">{ticket.ownerName ?? "Sem responsável"}</dd>
                              </dl>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
