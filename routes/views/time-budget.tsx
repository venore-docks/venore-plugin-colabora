"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Hourglass } from "lucide-react";
import { cn } from "@venore/plugin-sdk/ui";
import type { TimeBudget } from "../../contracts/types";
import { businessDaySeconds, deserializeCalendar, type BusinessCalendar, type SerializedCalendar } from "../../shared/business-hours";
import { FLOW_STEPS } from "../../shared/flow";
import { formatDuration } from "../../shared/stage-timers";
import { formatBusinessDuration, liveBudget, type BudgetStatus } from "../../shared/time-budget";

// Tempo e prazo ao vivo (v1.19.0). O servidor mede até `measuredAt`; aqui só se soma o que passou desde então
// (shared/time-budget.ts). Cor só no que pede atenção: prazo vencido/acima do previsto (vermelho), em risco, vence em
// breve e 80% do previsto (amarelo). O texto sempre diz o número; a cor só reforça.

// Relógio da tela: um tique por intervalo (o padrão, 1 s, serve ao detalhe; listas usam 15 s). Começa no instante
// medido pelo servidor (`initial`), para o HTML do servidor e a hidratação baterem, e pula para agora em seguida.
export function useNow(intervalMs: number, initial: string): Date {
  const [now, setNow] = useState(() => new Date(initial));
  useEffect(() => {
    const first = window.setTimeout(() => setNow(new Date()), 0);
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [intervalMs]);
  return now;
}

export function useCalendar(calendar: SerializedCalendar): BusinessCalendar {
  return useMemo(() => deserializeCalendar(calendar), [calendar]);
}

// Atualiza os dados da tela de tempos em tempos (só com a aba visível). A leitura da equipe fica 20 s em cache no
// servidor, então isso não aumenta a carga no Zammad.
export function LiveRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    }, seconds * 1000);
    return () => window.clearInterval(id);
  }, [router, seconds]);
  return null;
}

function dueLabel(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

// "vence em 1d 03h úteis" / "estourou há 2d 04h 10m".
export function deadlineText(status: BudgetStatus, daySeconds: number): string | null {
  const deadline = status.deadline;
  if (!deadline) return null;
  if (deadline.tone === "overdue") return `prazo estourou há ${formatDuration(deadline.overdueMs / 1000)}`;
  return deadline.leftS === 0 ? "prazo vence na próxima abertura do expediente" : `prazo vence em ${formatBusinessDuration(deadline.leftS, daySeconds)} úteis`;
}

const toneText = (tone: "danger" | "warning" | null) => (tone === "danger" ? "font-medium text-destructive" : tone === "warning" ? "text-warning" : undefined);

function EffortBar({ ratio, tone }: { ratio: number; tone: "ok" | "warning" | "over" }) {
  const width = Math.min(100, Math.round(ratio * 100));
  return (
    <span
      className="relative block h-1.5 w-full overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-label="Consumo do tempo previsto"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
    >
      <span className={cn("absolute inset-y-0 start-0 rounded-full", tone === "over" ? "bg-destructive" : tone === "warning" ? "bg-warning" : "bg-primary")} style={{ width: `${width}%` }} />
    </span>
  );
}

// Tela do chamado (equipe): o bloco "Tempo e prazo", aberto, acima do Próximo passo.
export function TimeBudgetPanel({ budget, calendar: serialized }: { budget: TimeBudget; calendar: SerializedCalendar }) {
  const calendar = useCalendar(serialized);
  const now = useNow(1000, budget.measuredAt);
  const status = liveBudget(budget, calendar, now);
  const day = businessDaySeconds(calendar);
  const { effort, deadline } = status;
  const stepLabel = FLOW_STEPS[budget.step].label;

  return (
    <section className="space-y-3 rounded-lg border bg-card px-3 py-3" aria-label="Tempo e prazo">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Hourglass className="size-4 text-muted-foreground" aria-hidden />
        Tempo e prazo
        {status.stepElapsedMs !== null && (
          <span className="ms-auto text-xs font-normal text-muted-foreground tabular-nums" title="Tempo corrido na etapa atual">
            {stepLabel} há {formatDuration(status.stepElapsedMs / 1000, true)}
          </span>
        )}
      </h3>

      <div className="space-y-1.5">
        <p className="flex items-baseline justify-between gap-3 text-sm">
          <span className="text-muted-foreground">Tempo previsto</span>
          <span className={cn("text-foreground tabular-nums", effort && toneText(effort.tone === "over" ? "danger" : effort.tone === "warning" ? "warning" : null))}>
            {effort
              ? `${formatBusinessDuration(effort.usedS, day)} de ${formatBusinessDuration(effort.estimateS, day)}`
              : budget.estimateS === null
                ? "não definido"
                : "sem registro ainda"}
          </span>
        </p>
        {effort && <EffortBar ratio={effort.ratio} tone={effort.tone} />}
        <p className="text-xs text-muted-foreground">
          {effort ? (
            <>
              <span className={cn("tabular-nums", toneText(effort.tone === "over" ? "danger" : effort.tone === "warning" ? "warning" : null))}>
                {effort.tone === "over" ? `passou ${formatBusinessDuration(effort.overS, day)} do previsto` : `${Math.round(effort.ratio * 100)}% usado`}
              </span>
              {" · "}
            </>
          ) : status.usedS !== null && status.usedS > 0 ? (
            `${formatBusinessDuration(status.usedS, day)} trabalhadas · `
          ) : null}
          {budget.step === "em_andamento" ? "contando agora (horas úteis)" : `parado: só Em andamento conta`}
        </p>
      </div>

      <div className="space-y-0.5 border-t pt-2.5">
        <p className="flex items-baseline justify-between gap-3 text-sm">
          <span className="text-muted-foreground">Prazo de entrega</span>
          <span className="text-foreground">{deadline ? dueLabel(deadline.iso, calendar.timezone) : "não definido"}</span>
        </p>
        {deadline && (
          <p className={cn("text-xs tabular-nums", toneText(deadline.tone === "overdue" ? "danger" : deadline.tone === "soon" ? "warning" : null) ?? "text-muted-foreground")}>
            {deadlineText(status, day)}
          </p>
        )}
      </div>

      {status.risk && effort && deadline && (
        <p className="flex items-start gap-1.5 rounded-md border border-warning-border bg-warning-soft px-2.5 py-2 text-xs text-foreground">
          <AlertTriangle className="mt-px size-3.5 shrink-0 text-warning" aria-hidden />
          <span>
            <strong className="font-medium">Em risco:</strong> faltam {formatBusinessDuration(effort.estimateS - effort.usedS, day)} de trabalho e restam{" "}
            {formatBusinessDuration(deadline.leftS, day)} úteis até o prazo.
          </span>
        </p>
      )}
    </section>
  );
}

// Linhas de lista (Fila, Início do gestor, página do agente): o prazo e o consumo do previsto em poucas palavras, com a
// etapa atual e há quanto tempo (`withStep`). Atualiza a cada 15 s (a lista mostra minutos).
export function BudgetInline({ budget, calendar: serialized, withStep = false }: { budget: TimeBudget; calendar: SerializedCalendar; withStep?: boolean }) {
  const calendar = useCalendar(serialized);
  const now = useNow(15_000, budget.measuredAt);
  const status = liveBudget(budget, calendar, now);
  const day = businessDaySeconds(calendar);
  const parts: { key: string; text: string; tone: "danger" | "warning" | null; title: string }[] = [];
  if (withStep && status.stepElapsedMs !== null) {
    parts.push({ key: "step", text: `${FLOW_STEPS[budget.step].label.toLowerCase()} há ${formatDuration(status.stepElapsedMs / 1000)}`, tone: null, title: "Tempo corrido na etapa atual" });
  }
  if (status.deadline) {
    const tone = status.deadline.tone === "overdue" ? "danger" : status.deadline.tone === "soon" ? "warning" : null;
    parts.push({ key: "deadline", text: deadlineText(status, day) ?? "", tone, title: `Prazo de entrega: ${dueLabel(status.deadline.iso, calendar.timezone)}` });
  }
  if (status.effort) {
    const { effort } = status;
    const tone = effort.tone === "over" ? "danger" : effort.tone === "warning" ? "warning" : null;
    const text = effort.tone === "over" ? `+${formatBusinessDuration(effort.overS, day)} além do previsto` : `${Math.round(effort.ratio * 100)}% do previsto`;
    parts.push({ key: "effort", text, tone, title: `Tempo previsto: ${formatBusinessDuration(effort.usedS, day)} de ${formatBusinessDuration(effort.estimateS, day)} úteis em Em andamento` });
  }
  if (status.risk) parts.push({ key: "risk", text: "em risco", tone: "warning", title: "O trabalho que falta não cabe nas horas úteis até o prazo" });
  if (parts.length === 0) return null;
  return (
    <>
      {parts.map((part) => (
        <span key={part.key} title={part.title} className={cn("tabular-nums", toneText(part.tone))}>
          · {part.text}
        </span>
      ))}
    </>
  );
}
