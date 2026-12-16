import Link from "../public/nav-link";
import { ArrowDown, CircleCheck, MessagesSquare, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Button, cn } from "@venore/plugin-sdk/ui";
import { conversationJump, countLabel, splitOpening, type ConversationJump } from "../../shared/conversation-jump";
import { loadPlanner } from "../../shared/planner-bridge";
import { surfaceFor, type SurfaceKey } from "../../shared/routes";
import { Conversation, OpeningRequest } from "../public/conversation";
import { ReplyProvider } from "../public/reply-context";
import { BlockedNotice, formatDateTime } from "../public/shared";
import { ReplyBox } from "../public/ticket-actions";
import { ChildTickets, ParentLink } from "./child-tickets";
import { enterSurface } from "./context";
import { ColaboraFrame } from "./frame";
import { loadTicketForView } from "./ticket-data";
import { TicketEquipmentSection } from "./ticket-equipment";
import { TicketPlanner } from "./ticket-planner";
import { TicketRequesterPlan } from "./ticket-requester-plan";
import { TicketProperties } from "./ticket-properties";

// A tela de um chamado, nas duas superfícies. Solicitante: vê as mensagens e responde. Agente (chamado
// atribuído a ele): vê também as notas internas e o solicitante, e atende (responde, nota, estado, prioridade).
// Gestor/admin: vê chamados da equipe e da fila e ALOCA (atribui/realoca/devolve à fila).
// (Dono dos controles: allocation-controls.tsx = gestor; attendance-controls.tsx = agente.)
//
// Hierarquia da coluna (v1.48.0), três partes com título:
//   Pedido               a 1ª mensagem (texto + respostas do formulário), fora da conversa
//   Divisão do trabalho  só a equipe: o pai (no filho), os chamados filhos e o Planner
//   Conversa             as mensagens depois do pedido e a caixa de resposta (`#conversa`)
// No topo, o atalho "Ir para a conversa"; com resposta nova de quem a pessoa espera, ele vira o aviso (no lugar dos
// banners "O solicitante respondeu" / "A equipe respondeu").
export async function TicketView({ surfaceKey, ticketNumber }: { surfaceKey: SurfaceKey; ticketNumber: string }) {
  const surface = surfaceFor(surfaceKey);
  const entered = await enterSurface(surface.detail(ticketNumber));
  if (!entered.ok) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={null} active={null} title="Chamado" backHref={surface.mine}>
        <BlockedNotice title="Chamado" message={entered.message} />
      </ColaboraFrame>
    );
  }
  const { viewer } = entered;

  const result = await loadTicketForView(ticketNumber);
  if (!result.success) {
    return (
      <ColaboraFrame surfaceKey={surfaceKey} viewer={viewer} active={null} title="Chamado" backHref={surface.mine}>
        <BlockedNotice title="Chamado" message={result.error.message} />
      </ColaboraFrame>
    );
  }
  const ticket = result.data;
  const agent = ticket.agent;
  // Chamado filho volta para o PAI (que, se também for filho, volta para o dele…): a cadeia inteira de volta até o
  // chamado raiz, que então volta para a lista.
  const backHref = ticket.parent ? surface.detail(ticket.parent.number) : agent ? (ticket.owner === null ? surface.queue : surface.assigned) : surface.mine;
  const backLabel = ticket.parent ? `Voltar ao chamado pai #${ticket.parent.number}` : undefined;
  const readOnly = Boolean(viewer.viewingAs && !viewer.viewingAs.acting);

  const { opening, rest } = splitOpening(ticket.messages);
  // Resposta nova que pede a vez de quem vê: o solicitante (equipe) ou a equipe (solicitante, sem decisão pendente).
  const freshFrom = agent ? (ticket.customerWaiting ? "customer" : null) : ticket.awaitingYou && ticket.customerActions.length === 0 && ticket.customerCanReply ? "team" : null;
  const jump = conversationJump(rest, freshFrom);

  // Divisão do trabalho: só a equipe. O Planner é opcional (plugin) e fica fora do "ver como".
  const withPlanner = Boolean(agent && !readOnly && (await loadPlanner()));
  const withChildren = Boolean(agent && (ticket.children.length > 0 || (agent.canCreateChild && !readOnly)));
  const withWork = Boolean(agent && (ticket.parent || withChildren || withPlanner));
  const open = ticket.openChildren;
  const workNote = ticket.children.length === 0 ? null : open > 0 ? `${open} ${open === 1 ? "filho" : "filhos"} em aberto` : "filhos finalizados";

  return (
    <ColaboraFrame
      surfaceKey={surfaceKey}
      viewer={viewer}
      active={null}
      title={surfaceKey === "app" ? `#${ticket.number}` : ticket.title}
      subtitle={surfaceKey === "app" ? ticket.group : `#${ticket.number} · ${ticket.group} · aberto em ${formatDateTime(ticket.createdAt)}`}
      backHref={backHref}
      backLabel={backLabel}
    >
      <ReplyProvider>
        <div className="max-w-3xl space-y-8 pb-6">
          <div className="space-y-4">
            <ConversationJumpLink jump={jump} />

            {/* Portal: no desktop as propriedades estão na barra contextual (ticket-sidebar.tsx) e aqui fica só a
                coluna do chamado; no celular e no app, empilhadas logo abaixo do atalho. */}
            <div className={surfaceKey === "portal" ? "lg:hidden" : undefined}>
              <TicketProperties ticket={ticket} surfaceKey={surfaceKey} readOnly={readOnly} />
            </div>

            {ticket.flowStep === "finalizado" && (
              <div className="flex flex-col gap-3 rounded-lg border bg-card p-3 text-sm text-foreground sm:flex-row sm:items-center">
                <CircleCheck className="size-5 shrink-0 text-success" />
                <span className="flex-1">
                  <strong>Este chamado foi finalizado.</strong> Precisa de algo mais? Abra um novo chamado.
                </span>
                {!agent && (
                  <Button asChild size="sm" variant="outline" className="h-10">
                    <Link href={surface.newTicket}>
                      <Plus className="size-4" />
                      Novo chamado
                    </Link>
                  </Button>
                )}
              </div>
            )}
            {ticket.closed && !ticket.flowStep && (
              <div className="flex items-start gap-3 rounded-lg border bg-card p-3 text-sm text-foreground">
                <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" />
                <span>
                  <strong>Este chamado está encerrado.</strong>
                  {agent ? " Para reabrir, mude o estado em Atendimento." : " Se ainda precisa de ajuda, escreva abaixo — a equipe será avisada."}
                </span>
              </div>
            )}
          </div>

          {opening && (
            <section aria-labelledby="secao-pedido" className="space-y-3">
              <SectionHeading id="secao-pedido">Pedido</SectionHeading>
              <OpeningRequest message={opening} />
            </section>
          )}

          <TicketEquipmentSection
            ticketId={ticket.id}
            agent={Boolean(agent)}
            canAdd={Boolean(agent) && !viewer.viewingAs && !ticket.closed}
            heading={(count) => <SectionHeading id="secao-equipamento">{count <= 1 ? "Equipamento" : "Equipamentos"}</SectionHeading>}
          />

          {withWork && (
            <section aria-labelledby="secao-divisao" className="space-y-3">
              <SectionHeading id="secao-divisao" note={workNote}>
                Divisão do trabalho
              </SectionHeading>
              <div className="space-y-3">
                {ticket.parent && <ParentLink parent={ticket.parent} surfaceKey={surfaceKey} />}
                {withChildren && <ChildTickets ticket={ticket} surfaceKey={surfaceKey} readOnly={readOnly} />}
                {/* Planner do chamado (plugin Planner, opcional): o bloco é dele e recolhe; a escolha fica no navegador. */}
                {withPlanner && <TicketPlanner ticketId={ticket.id} surfaceKey={surfaceKey} />}
              </div>
            </section>
          )}

          {/* Solicitante: o plano de atendimento, se a equipe escolheu mostrar (fora do "ver como", como o Planner). */}
          {!agent && !viewer.viewingAs && (
            <TicketRequesterPlan
              ticketId={ticket.id}
              heading={(note) => (
                <SectionHeading id="secao-plano" note={note || null}>
                  Plano de atendimento
                </SectionHeading>
              )}
            />
          )}

          <section id="conversa" aria-labelledby="secao-conversa" className="scroll-mt-24 space-y-5">
            <SectionHeading id="secao-conversa" note={countLabel(rest.length)}>
              Conversa
            </SectionHeading>
            <Conversation messages={rest} />

            {viewer.viewingAs && !viewer.viewingAs.acting ? (
              // "Ver como" só leitura: no lugar da caixa de resposta, o aviso. ("Agir como" segue para a caixa normal.)
              <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">
                Aqui {viewer.viewingAs.name} responderia ao chamado. No “ver como” nada é enviado em nome de outra pessoa.
              </p>
            ) : !agent && !ticket.customerCanReply ? (
              // Fluxo da FEM: em Concluído/Não autorizado a resposta é pelos botões; em Finalizado, novo chamado.
              ticket.flowStep === "finalizado" ? null : (
                <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">{ticket.customerReplyBlocked}</p>
              )
            ) : (
              <ReplyBox
                ticketId={ticket.id}
                closed={ticket.closed}
                agent={agent ? { canWork: agent.canComment, choice: agent.replyChoice, asRequester: agent.repliesAsRequester, blockedMessage: blockedMessage(ticket.owner?.name ?? null, agent.canAllocate) } : null}
              />
            )}
          </section>
        </div>
      </ReplyProvider>
    </ColaboraFrame>
  );
}

// Título de seção da coluna do chamado: discreto (caixa alta pequena) e com a linha até o fim, que separa as partes.
function SectionHeading({ id, note, children }: { id: string; note?: string | null; children: ReactNode }) {
  return (
    <h2 id={id} className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase after:h-px after:flex-1 after:bg-border">
      {children}
      {note && <span className="font-normal tracking-normal normal-case">{note}</span>}
    </h2>
  );
}

// "Ir para a conversa": destaque suave (não disputa com o botão cheio do Próximo passo). Com resposta nova, vira o aviso
// em âmbar com o trecho dela.
function ConversationJumpLink({ jump }: { jump: ConversationJump }) {
  const fresh = jump.fresh;
  return (
    <a
      href="#conversa"
      className={cn(
        "flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        fresh ? "border-warning-border bg-warning-soft hover:border-warning" : "border-primary/30 bg-primary/10 hover:bg-primary/15",
      )}
    >
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-md", fresh ? "bg-warning/15 text-warning" : "bg-primary/15 text-primary")}>
        <MessagesSquare className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          {fresh && <span aria-hidden className="size-2 shrink-0 rounded-full bg-warning" />}
          <span className="truncate">{fresh ? fresh.title : "Conversa"}</span>
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {fresh ? `“${fresh.excerpt}”` : [jump.countLabel, jump.lastLabel].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className={cn("inline-flex shrink-0 items-center gap-1 text-sm font-medium", fresh ? "text-foreground" : "text-primary")}>
        <span className="hidden sm:inline">{fresh ? "Ver resposta" : "Ir para a conversa"}</span>
        <ArrowDown className="size-4" aria-hidden />
      </span>
    </a>
  );
}

// Por que a pessoa não pode responder este chamado (ele não está com ela).
function blockedMessage(ownerName: string | null, canAllocate: boolean): string {
  if (ownerName === null) {
    return canAllocate ? "Este chamado está na fila. Atribua a um agente (em Responsável) para ele atender e responder." : "Este chamado não está atribuído a você.";
  }
  return `Este chamado está com ${ownerName}. Só quem atende responde ao solicitante.`;
}
