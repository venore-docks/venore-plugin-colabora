import Link from "../public/nav-link";
import { ChevronRight, GitBranch, Network } from "lucide-react";
import type { LinkedTicket, TicketDetail } from "../../contracts/types";
import { surfaceFor, type SurfaceKey } from "../../shared/routes";
import { StateBadge } from "../public/shared";
import { TicketNumber } from "../public/ticket-number";
import { ChildTicketDialog } from "./child-ticket-dialog";

// Chamados filhos na seção "Divisão do trabalho" da coluna do chamado (v1.48.0; antes ficavam no fim da barra de
// propriedades). Um cartão: cabeçalho (contagem + "Criar chamado filho", em contorno) e a lista `divide-y`. Sem filho, uma
// linha só, como a do Planner vazio. `id="filhos"`: o "Ver filhos" do Próximo passo rola até aqui.
export function ChildTickets({ ticket, surfaceKey, readOnly }: { ticket: TicketDetail; surfaceKey: SurfaceKey; readOnly: boolean }) {
  const agent = ticket.agent;
  if (!agent) return null;
  const canCreate = agent.canCreateChild && !readOnly;
  if (ticket.children.length === 0 && !canCreate) return null;
  const surface = surfaceFor(surfaceKey);
  const open = ticket.openChildren;
  const create = canCreate ? <ChildTicketDialog parentId={ticket.id} isSupervisor={agent.canAllocate} assignees={agent.assignees} groups={agent.childGroups} /> : null;

  if (ticket.children.length === 0) {
    return (
      <section id="filhos" aria-label="Chamados filhos" className="flex scroll-mt-24 flex-wrap items-center gap-x-2 gap-y-2 rounded-lg border bg-card px-4 py-2.5">
        <span className="text-sm font-semibold text-foreground">Chamados filhos</span>
        <span className="min-w-0 flex-1 text-xs text-muted-foreground">Peça parte do atendimento a outro setor ou divida em subtarefas.</span>
        {create}
      </section>
    );
  }

  return (
    <section id="filhos" aria-label="Chamados filhos" className="scroll-mt-24 overflow-hidden rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 px-4 py-2.5">
        <GitBranch className="size-4 text-muted-foreground" aria-hidden />
        <h3 className="text-sm font-semibold text-foreground">Chamados filhos</h3>
        <span className="min-w-0 flex-1 text-xs text-muted-foreground">{open > 0 ? `${open} de ${ticket.children.length} em aberto` : "todos finalizados"}</span>
        {create}
      </div>
      <ul className="divide-y border-t">
        {ticket.children.map((child) => (
          <ChildRow key={child.id} child={child} href={surface.detail(child.number)} />
        ))}
      </ul>
    </section>
  );
}

function ChildRow({ child, href }: { child: LinkedTicket; href: string }) {
  const meta = [child.group, child.ownerName ? `com ${child.ownerName}` : "sem responsável"].join(" · ");
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{child.title}</span>
          <span className="flex min-w-0 items-baseline gap-1.5 text-xs text-muted-foreground">
            <TicketNumber number={child.number} />
            <span className="truncate">{meta}</span>
          </span>
        </span>
        <StateBadge label={child.stateLabel} tone={child.stateTone} color={child.stateColor} />
      </Link>
    </li>
  );
}

// No chamado filho, o pai: uma linha clicável com o estado dele, no topo da "Divisão do trabalho".
export function ParentLink({ parent, surfaceKey }: { parent: LinkedTicket; surfaceKey: SurfaceKey }) {
  return (
    <Link
      href={surfaceFor(surfaceKey).detail(parent.number)}
      className="flex items-center gap-3 rounded-lg border bg-card px-4 py-2.5 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Network className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-muted-foreground">Faz parte de</span>
        <span className="flex min-w-0 items-baseline gap-1.5 text-sm font-medium text-foreground">
          <TicketNumber number={parent.number} />
          <span className="truncate">{parent.title}</span>
        </span>
      </span>
      <StateBadge label={parent.stateLabel} tone={parent.stateTone} color={parent.stateColor} />
      <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
    </Link>
  );
}
