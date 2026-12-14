"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, Hourglass, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@venore/plugin-sdk/ui";
import { StaffFlowButtons } from "../public/flow-actions";
import type { AgentControls, AgentStateOption } from "../../contracts/types";
import { localNow } from "../../shared/answers";
import { tomorrowAtNineLocal } from "../../shared/agent-stats";
import { validatePending } from "../../shared/ticket-options";
import { updateNotice } from "../../shared/update-notice";
import { agentUpdateTicketAction } from "../public/actions";

// Valor do Select para "sem previsão" (o Select não aceita string vazia como item).
const NO_ESTIMATE = "__none__";

function asOption(state: AgentStateOption) {
  return { id: state.id, name: "", label: state.label, tone: state.tone, needsPending: state.needsPending };
}

// ATENDIMENTO (quem atende o chamado ou o supervisiona), num bloco só. Regra de design:
//   Próximo passo  a dica do fluxo + os botões do passo (1º cheio, demais em contorno). Chamado na fila e
//                  pessoa que aloca: escolher o responsável É o próximo passo (`allocation` vem em destaque).
//   Ajustes        à vista no mesmo bloco: realocar, prioridade, tempo previsto (gestor) e estado manual.
// `allocation` é o formulário de alocação (componente de servidor, com a dica do menos carregado), ou null.
export function AttendanceControls({
  ticketId,
  controls,
  allocation,
  currentEstimate,
  currentDeadline,
  openChildren = 0,
}: {
  ticketId: number;
  controls: AgentControls;
  allocation: React.ReactNode;
  // Filhos em aberto: a dica ganha "Ver filhos", que rola até a lista na coluna do chamado (`#filhos`).
  openChildren?: number;
  // Valor salvo do tempo previsto ("" = não definido).
  currentEstimate: string;
  // Prazo de entrega salvo, "YYYY-MM-DDTHH:mm" em UTC-3 ("" = não definido).
  currentDeadline: string;
}) {
  const router = useRouter();
  const [stateId, setStateId] = useState(controls.stateId);
  const [priorityId, setPriorityId] = useState(controls.priorityId);
  const [estimate, setEstimate] = useState(currentEstimate);
  const [deadline, setDeadline] = useState(currentDeadline);
  const [pendingTime, setPendingTime] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  if (!controls.canEdit && !allocation && !controls.canSetEstimate) return null;

  const allocationFirst = Boolean(allocation) && controls.ownerId === null;
  const state = controls.states.find((candidate) => candidate.id === stateId);
  const estimateChanged = controls.canSetEstimate && estimate !== currentEstimate;
  const deadlineChanged = controls.canSetEstimate && controls.hasDeadline && deadline !== currentDeadline;
  const dirty = stateId !== controls.stateId || priorityId !== controls.priorityId || estimateChanged || deadlineChanged;

  // Atalhos: só os que fazem sentido a partir do estado atual.
  const inProgress = controls.states.find((candidate) => candidate.tone === "open");
  const pendingState = controls.states.find((candidate) => candidate.needsPending && /retorno/i.test(candidate.label)) ?? controls.states.find((candidate) => candidate.needsPending);
  const closedState = controls.states.find((candidate) => candidate.tone === "closed");

  function send(update: { stateId?: number; pendingTime?: string; priorityId?: number; estimate?: string; deadline?: string }, done: string) {
    startTransition(async () => {
      const result = await agentUpdateTicketAction({ ticketId, ...update });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const notice = updateNotice(result.data);
      toast.success(notice ? `${done} ${notice}` : done);
      // Dentro da mesma transição: o botão segue ocupado até a tela atualizar (evita o segundo clique).
      startTransition(() => router.refresh());
    });
  }

  function save() {
    if (state && stateId !== controls.stateId) {
      const problem = validatePending(asOption(state), pendingTime);
      setError(problem);
      if (problem) return;
    }
    setError(null);
    send(
      {
        stateId: stateId !== controls.stateId ? stateId : undefined,
        pendingTime: state?.needsPending && stateId !== controls.stateId ? pendingTime : undefined,
        priorityId: priorityId !== controls.priorityId ? priorityId : undefined,
        estimate: estimateChanged ? estimate : undefined,
        deadline: deadlineChanged ? deadline : undefined,
      },
      "Alterações salvas.",
    );
  }

  function quickPending() {
    if (!pendingState) return;
    const until = tomorrowAtNineLocal();
    const problem = validatePending(asOption(pendingState), until);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    send({ stateId: pendingState.id, pendingTime: until }, "Chamado pendente até amanhã, 9h.");
  }

  // No fluxo da FEM os atalhos são os botões do fluxo; os genéricos ficam de fora.
  const showInProgress = controls.canEdit && !controls.inFlow && inProgress && inProgress.id !== controls.stateId;
  const showPending = controls.canEdit && !controls.inFlow && pendingState && pendingState.id !== controls.stateId;
  const showClose = controls.canEdit && !controls.inFlow && closedState && closedState.id !== controls.stateId;
  const hasQuick = showInProgress || showPending || showClose;
  const hasFlow = controls.canEdit && controls.flowActions.length > 0;
  // Estados que pedem uma escolha (Em pausa → motivo) só pelo botão do fluxo, que abre o diálogo.
  const viaButton = new Set(controls.flowActions.filter((action) => action.choice).map((action) => action.stateId));
  const manualStates = controls.states.filter((option) => option.id === controls.stateId || !viaButton.has(option.id));
  // Só o estado atual na lista = nada a mudar por aqui (o seletor some; fica a prioridade).
  const canChangeState = manualStates.some((option) => option.id !== controls.stateId);
  const hasNextStep = allocationFirst || hasFlow || hasQuick || Boolean(controls.flowHint);
  // Governança (v1.15.0): prioridade e estado manual são só do gestor/admin. O responsável trabalha pelos botões do
  // fluxo (as mesmas transições, validadas no servidor) e vê prioridade, tempo previsto e prazo sem poder mudá-los.
  const showManualState = controls.canAllocate && controls.canEdit && canChangeState;
  const showFields = controls.canSetPriority || controls.canSetEstimate || showManualState;

  return (
    <section className="@container space-y-4 rounded-lg border bg-card p-4 @md:p-5" aria-label="Atendimento">
      {hasNextStep && (
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-foreground">Próximo passo</h3>
          {controls.flowHint && (
            <p className="text-sm text-muted-foreground">
              {controls.flowHint}
              {openChildren > 0 && (
                <>
                  {" "}
                  <a href="#filhos" className="font-medium text-foreground underline underline-offset-2 hover:text-primary">
                    Ver filhos
                  </a>
                </>
              )}
            </p>
          )}
        </div>
      )}

      {allocationFirst && allocation}

      {hasFlow && <StaffFlowButtons ticketId={ticketId} actions={controls.flowActions} disabled={busy} />}

      {hasQuick && (
        <div className="grid gap-2 @md:flex @md:flex-wrap">
          {showInProgress && (
            <Button type="button" variant="outline" className="h-10 justify-start @md:justify-center" disabled={busy} onClick={() => send({ stateId: inProgress.id }, "Chamado em andamento.")}>
              <PlayCircle className="size-4" />
              Marcar em andamento
            </Button>
          )}
          {showPending && (
            <Button type="button" variant="outline" className="h-10 justify-start @md:justify-center" disabled={busy} onClick={quickPending}>
              <Hourglass className="size-4" />
              Pendente até amanhã 9h
            </Button>
          )}
          {showClose && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="outline" className="h-10 justify-start @md:justify-center" disabled={busy}>
                  <CircleCheck className="size-4" />
                  Encerrar
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Encerrar este chamado?</AlertDialogTitle>
                  <AlertDialogDescription>O solicitante será avisado de que o assunto foi resolvido. Você pode reabrir depois, se precisar.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Ainda não</AlertDialogCancel>
                  <AlertDialogAction onClick={() => send({ stateId: closedState.id }, "Chamado encerrado.")}>Sim, encerrar</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      )}

      {/* Ajustes à vista, no mesmo bloco (sem "Mais opções"): responsável (quando já tem), prioridade, tempo
          previsto (só gestor) e estado manual. Um só "Salvar alterações" para os campos. */}
      {!allocationFirst && allocation && <div className={hasNextStep || hasFlow || hasQuick ? "border-t pt-4" : undefined}>{allocation}</div>}
      {showFields && (
        <div className={hasNextStep || hasFlow || hasQuick || (allocation && !allocationFirst) ? "space-y-3 border-t pt-4" : "space-y-3"}>
          <div className="grid gap-3 @md:grid-cols-2">
            {controls.canSetPriority && (
              <label className="space-y-1.5 text-sm">
                <span className="text-muted-foreground">Prioridade</span>
                <Select value={String(priorityId)} onValueChange={(value) => setPriorityId(Number(value))}>
                  <SelectTrigger className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {controls.priorities.map((option) => (
                      <SelectItem key={option.id} value={String(option.id)}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            )}
            {controls.canSetEstimate && (
              <label className="space-y-1.5 text-sm">
                <span className="text-muted-foreground">Tempo previsto</span>
                <Select value={estimate || NO_ESTIMATE} onValueChange={(value) => setEstimate(value === NO_ESTIMATE ? "" : value)}>
                  <SelectTrigger className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_ESTIMATE}>Não definido</SelectItem>
                    {controls.estimateOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            )}
            {controls.canSetEstimate && controls.hasDeadline && (
              <label className="space-y-1.5 text-sm">
                <span className="text-muted-foreground">Prazo de entrega</span>
                <Input type="datetime-local" className="h-10" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
              </label>
            )}
            {showManualState && (
              <label className="space-y-1.5 text-sm">
                <span className="text-muted-foreground">Mudar estado manualmente</span>
                <Select value={String(stateId)} onValueChange={(value) => setStateId(Number(value))}>
                  <SelectTrigger className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {manualStates.map((option) => (
                      <SelectItem key={option.id} value={String(option.id)}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            )}
          </div>

          {state?.needsPending && stateId !== controls.stateId && (
            <label className="block space-y-1.5 text-sm">
              <span className="text-muted-foreground">Até quando? (o chamado volta a aparecer nessa data)</span>
              <Input type="datetime-local" className="h-10" min={localNow()} value={pendingTime} onChange={(event) => setPendingTime(event.target.value)} />
            </label>
          )}

          {dirty && (
            <Button variant="outline" className="h-10 w-full @md:w-auto" disabled={busy} onClick={save}>
              {busy ? "Salvando…" : "Salvar alterações"}
            </Button>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
