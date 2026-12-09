import { Flag } from "lucide-react";
import type { TicketDetail } from "../../contracts/types";
import { isUrgentPriority } from "../../shared/agent-stats";
import type { SurfaceKey } from "../../shared/routes";
import { CustomerDecisionPanel } from "../public/flow-actions";
import { FlowProgress } from "../public/flow-progress";
import { StateBadge, formatDateTime } from "../public/shared";
import { TagChips } from "../public/tag-chips";
import { TicketStateButton } from "../public/ticket-actions";
import { AllocationControls } from "./allocation-controls";
import { AttendanceControls } from "./attendance-controls";
import { RequesterChange } from "./requester-change";
import { SectorTransfer } from "./sector-transfer";
import { ChildTickets, ParentLink } from "./child-tickets";
import { StageTimersPanel } from "./stage-timers";
import { TimeBudgetPanel } from "./time-budget";
import { elapsedSince } from "../../shared/format";
import { TicketHistory } from "./ticket-history";

// Propriedades do chamado. No portal em desktop vão para a BARRA CONTEXTUAL (ticket-sidebar.tsx); no celular e
// no app ficam acima da conversa (ticket-view.tsx). Regra de design: uma linha de status (estado, pessoas, data)
// + a barra de etapas, sem cartão; o único bloco é a decisão (solicitante) ou o "Próximo passo" (equipe).
// `@container`: os controles se ajustam à largura de onde estão (coluna estreita da barra ou tela cheia).
export function TicketProperties({ ticket, surfaceKey, readOnly }: { ticket: TicketDetail; surfaceKey: SurfaceKey; readOnly: boolean }) {
  const agent = ticket.agent;
  const urgent = agent && isUrgentPriority(ticket.priorityLabel);
  const overdue = !ticket.closed && ticket.deadline !== null && Date.parse(ticket.deadline.iso) < new Date().getTime();
  const people = agent
    ? [ticket.requester.name, ticket.owner ? `com ${ticket.owner.name}` : "na fila"]
    : [ticket.owner ? `Com ${ticket.owner.name}` : "Aguardando um responsável"];

  return (
    <div className="@container space-y-4">
      <section aria-label="Dados do chamado" className="space-y-3">
        {surfaceKey === "app" && <h2 className="text-lg leading-snug font-semibold break-words text-foreground">{ticket.title}</h2>}
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-muted-foreground">
          <StateBadge label={ticket.stateLabel} tone={ticket.stateTone} color={ticket.stateColor} />
          {urgent && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
              <Flag className="size-3.5" aria-hidden />
              {ticket.priorityLabel}
            </span>
          )}
          {/* Prazo de entrega vencido (todos veem o prazo, então todos veem o atraso). Só Finalizado encerra. */}
          {overdue && (
            <span className="text-xs font-medium text-destructive">
              Prazo vencido {elapsedSince(ticket.deadline!.iso)}
            </span>
          )}
          <span>
            {people.join(" · ")} · aberto em {formatDateTime(ticket.createdAt)}
            {/* Prazo de entrega (compromisso do setor): todos veem. Tempo previsto (esforço): só a equipe. */}
            {ticket.deadline && (
              <>
                {" · "}
                <span className="text-foreground">prazo: {formatDateTime(ticket.deadline.iso)}</span>
              </>
            )}
            {ticket.estimate?.label && (
              <>
                {" · "}
                <span className="text-foreground">tempo previsto: {ticket.estimate.label}</span>
              </>
            )}
          </span>
        </p>
        {ticket.pauseReason && <p className="text-sm text-muted-foreground">Motivo da pausa: <span className="text-foreground">{ticket.pauseReason}</span></p>}
        {/* Anotações só do Colabora (ex.: pausa automática), discretas: a mais recente. */}
        {ticket.pluginNotes.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {ticket.pluginNotes[0].text} · {formatDateTime(ticket.pluginNotes[0].createdAt)}
          </p>
        )}
        {ticket.flowStep && <FlowProgress step={ticket.flowStep} waitOrigin={ticket.waitOrigin} />}
        {ticket.parent && <ParentLink parent={ticket.parent} surfaceKey={surfaceKey} />}
        {agent && <TagChips tags={ticket.tags} stateLabel={ticket.stateLabel} />}
        {/* Equipe do setor troca o solicitante (inclusive quem abriu o chamado para si e o vê como solicitante). */}
        {ticket.canChangeRequester && !readOnly && <RequesterChange ticketId={ticket.id} currentName={ticket.requester.name} surfaceKey={surfaceKey} />}
        {/* Aberto no setor errado (ex.: Tecnologia, mas quem executa é a Manutenção): quem atende ou o gestor transfere. */}
        {agent?.canTransfer && !readOnly && <SectorTransfer ticketId={ticket.id} currentGroup={ticket.group} groups={agent.transferGroups} surfaceKey={surfaceKey} />}
        {/* Fora do fluxo da FEM: colaborador da equipe vendo o PRÓPRIO pedido encerra/reabre como antes. */}
        {!agent && !ticket.flowStep && ticket.canClose && <TicketStateButton ticketId={ticket.id} closed={ticket.closed} />}
      </section>

      {ticket.customerActions.length > 0 && (
        <CustomerDecisionPanel
          ticketId={ticket.id}
          title={ticket.flowStep === "nao_autorizado" ? "Seu pedido não foi autorizado" : "Seu pedido foi concluído. Está tudo certo?"}
          hint={ticket.flowStep === "nao_autorizado" ? "Veja o motivo na conversa. Se ajustou o pedido, reenvie explicando o que mudou." : "Confira a entrega e nos diga."}
          note={ticket.flowStep === "nao_autorizado" ? undefined : "Sem resposta, finaliza em 48 h."}
          actions={ticket.customerActions}
          readOnly={readOnly}
        />
      )}

      {/* Tempo e prazo ao vivo (v1.19.0): aberto, logo acima do Próximo passo. Só a equipe recebe. */}
      {ticket.timeBudget && ticket.timeCalendar && <TimeBudgetPanel budget={ticket.timeBudget} calendar={ticket.timeCalendar} />}

      {agent && (
        <AttendanceControls
          key={`att-${ticket.id}-${agent.stateId}-${agent.priorityId}-${agent.ownerId}-${ticket.estimate?.value ?? ""}-${ticket.deadline?.local ?? ""}`}
          ticketId={ticket.id}
          controls={agent}
          currentEstimate={ticket.estimate?.value ?? ""}
          currentDeadline={ticket.deadline?.local ?? ""}
          allocation={agent.canAllocate ? <AllocationControls ticketId={ticket.id} controls={agent} /> : null}
        />
      )}

      {agent && !readOnly && <ChildTickets ticket={ticket} surfaceKey={surfaceKey} />}

      {ticket.stageTimers && <StageTimersPanel timers={ticket.stageTimers} />}

      {agent && <TicketHistory ticket={ticket} />}
    </div>
  );
}
