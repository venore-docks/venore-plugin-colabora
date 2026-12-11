import Link from "../../../public/nav-link";
import { ChevronRight, Flag } from "lucide-react";
import { cn } from "@venore/plugin-sdk/ui";
import type { TicketSummary } from "../../../../contracts/types";
import { isStale, isUrgentPriority, waitingLabel } from "../../../../shared/agent-stats";
import { LIST_CLASS, ROW_LINK_CLASS, StateBadge } from "../../../public/shared";
import { TicketNumber } from "../../../public/ticket-number";
import { TagInline } from "../../../public/tag-chips";
import type { SerializedCalendar } from "../../../../shared/business-hours";
import { BudgetInline } from "../../time-budget";

// Linha de chamado do agente (regra de design: um sinal por item). Título (com bandeira se urgente) e
// solicitante · setor · tempo (+ tags discretas); o tempo só ganha cor quando passou do prazo de retorno. O número abre a
// linha de detalhes. Usada no dashboard e em "Atribuídos a mim".
// `calendar` (v1.19.0): com ele, a linha mostra a etapa atual e há quanto tempo, o prazo e o consumo do previsto, ao vivo.
export function AgentTicketRow({ ticket, href, now, calendar }: { ticket: TicketSummary; href: string; now: Date; calendar?: SerializedCalendar }) {
  const urgent = isUrgentPriority(ticket.priorityLabel);
  const stale = isStale(ticket, now);
  return (
    <li>
      <Link href={href} className={ROW_LINK_CLASS}>
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
            {urgent && <Flag className="size-3.5 shrink-0 text-destructive" aria-label={`Prioridade ${ticket.priorityLabel}`} />}
            <span className="truncate">{ticket.title}</span>
          </span>
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
            <TicketNumber number={ticket.number} />
            <span className="truncate">
              {ticket.requesterName ? `${ticket.requesterName} · ` : ""}
              {ticket.group} ·{" "}
              <span className={cn(stale && "font-medium text-warning")}>
                {ticket.awaitingYou ? `esperando ${waitingLabel(ticket.updatedAt, now)}` : `atualizado ${waitingLabel(ticket.updatedAt, now)}`}
              </span>
            </span>
            {ticket.budget && calendar && <BudgetInline budget={ticket.budget} calendar={calendar} withStep />}
            {(ticket.tags?.length ?? 0) > 0 && <span aria-hidden>·</span>}
            <TagInline tags={ticket.tags} stateLabel={ticket.stateLabel} />
          </span>
        </span>
        <span className="shrink-0">
          <StateBadge label={ticket.stateLabel} tone={ticket.stateTone} color={ticket.stateColor} />
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
      </Link>
    </li>
  );
}

export function AgentTicketList({
  tickets,
  hrefFor,
  now,
  label,
  calendar,
  className,
}: {
  className?: string;
  tickets: TicketSummary[];
  /** Link da conversa pelo NÚMERO do chamado (#37117), como `surface.detail`. */
  hrefFor: (ticketNumber: string) => string;
  now: Date;
  label: string;
  calendar?: SerializedCalendar;
}) {
  return (
    <ul className={cn(LIST_CLASS, className)} aria-label={label}>
      {tickets.map((ticket) => (
        <AgentTicketRow key={ticket.id} ticket={ticket} href={hrefFor(ticket.number)} now={now} calendar={calendar} />
      ))}
    </ul>
  );
}
