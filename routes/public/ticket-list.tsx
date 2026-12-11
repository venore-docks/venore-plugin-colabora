import Link from "./nav-link";
import { ChevronRight } from "lucide-react";
import { cn } from "@venore/plugin-sdk/ui";
import type { TicketSummary } from "../../index";
import { AwaitingBadge, LIST_CLASS, ROW_LINK_CLASS, StateBadge, formatDateTime } from "./shared";
import type { SerializedCalendar } from "../../shared/business-hours";
import { BudgetInline } from "../views/time-budget";
import { TicketNumber } from "./ticket-number";

// Lista de chamados, igual no portal e no app. Cada linha abre a conversa na MESMA superfície
// (`hrefFor`); o Zammad não aparece. Regra de design: um cartão com divisórias, título + setor · data, selo
// neutro; `waiting` (o grupo que espera quem está olhando) troca o selo pelo "Aguardando você".
export function TicketGroup({
  title,
  tickets,
  hrefFor,
  waiting = false,
  muted = false,
  showRequester = false,
  waitingLabel,
  calendar,
}: {
  title: string;
  tickets: TicketSummary[];
  /** Link da conversa pelo NÚMERO do chamado (#37117), como `surface.detail`. */
  hrefFor: (ticketNumber: string) => string;
  waiting?: boolean;
  muted?: boolean;
  showRequester?: boolean;
  /** Texto do selo de espera quando quem espera não é quem está olhando (ex.: gestor vendo um agente). */
  waitingLabel?: string;
  /** Calendário de atendimento: com ele, as linhas da equipe mostram etapa, prazo e previsto ao vivo (v1.19.0). */
  calendar?: SerializedCalendar;
}) {
  if (tickets.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className={cn("flex items-center gap-2 text-sm font-semibold", muted ? "text-muted-foreground" : "text-foreground")}>
        {title}
        <span className="text-xs font-normal text-muted-foreground tabular-nums">{tickets.length}</span>
      </h2>
      <ul className={LIST_CLASS}>
        {tickets.map((ticket) => (
          <li key={ticket.id}>
            <Link href={hrefFor(ticket.number)} className={ROW_LINK_CLASS}>
              <span className="min-w-0 flex-1 space-y-0.5">
                <span className={cn("block truncate text-sm font-medium", muted ? "text-muted-foreground" : "text-foreground")}>{ticket.title}</span>
                <span className="flex min-w-0 items-baseline gap-1.5 text-xs text-muted-foreground">
                  <TicketNumber number={ticket.number} />
                  <span className="truncate">
                    {ticket.group}
                    {showRequester && ticket.requesterName ? ` · ${ticket.requesterName}` : ""} · {formatDateTime(ticket.updatedAt)}
                  </span>
                </span>
                {ticket.budget && calendar && (
                  <span className="flex flex-wrap gap-x-1 text-xs text-muted-foreground">
                    <BudgetInline budget={ticket.budget} calendar={calendar} withStep />
                  </span>
                )}
                {/* Aguardando solicitante: a pergunta da equipe, para a pessoa saber o que responder sem abrir. */}
                {waiting && ticket.question && <span className="line-clamp-2 text-xs text-foreground/80">“{ticket.question}”</span>}
              </span>
              {waiting ? <AwaitingBadge label={waitingLabel} /> : <StateBadge label={ticket.stateLabel} tone={ticket.stateTone} color={ticket.stateColor} />}
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
