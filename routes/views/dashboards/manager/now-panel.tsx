"use client";

import Link from "../../../public/nav-link";
import { cn } from "@venore/plugin-sdk/ui";
import type { NowMember } from "../../../../features/get-manager-dashboard/types";
import { businessDaySeconds, type SerializedCalendar } from "../../../../shared/business-hours";
import { formatDuration } from "../../../../shared/stage-timers";
import { countSignals, formatBusinessDuration, liveBudget, type BudgetCounts, type BudgetStatus } from "../../../../shared/time-budget";
import { LIST_CLASS } from "../../../public/shared";
import { TicketNumber } from "../../../public/ticket-number";
import { deadlineText, useCalendar, useNow } from "../../time-budget";

// "Agora no setor" (v1.19.0): o que cada agente está fazendo neste momento, com os relógios contando na tela. Responde
// "o setor está dando conta agora?": quem está em atendimento, há quanto tempo, quanto do previsto já foi, o prazo, e
// os sinais dos outros chamados de cada um (prazo estourado, acima do previsto, em risco). Os dados voltam a cada 60 s
// (LiveRefresh na tela); entre uma volta e outra, a conta é local.

function signalsText(counts: BudgetCounts): { text: string; tone: "danger" | "warning" } | null {
  const parts: string[] = [];
  if (counts.overdue > 0) parts.push(`${counts.overdue} ${counts.overdue === 1 ? "prazo estourado" : "prazos estourados"}`);
  if (counts.over > 0) parts.push(`${counts.over} acima do previsto`);
  if (counts.risk > 0) parts.push(`${counts.risk} em risco`);
  if (parts.length === 0) return null;
  return { text: parts.join(" · "), tone: counts.overdue > 0 || counts.over > 0 ? "danger" : "warning" };
}

function EffortMini({ status, day }: { status: BudgetStatus; day: number }) {
  const effort = status.effort;
  if (!effort) return status.usedS !== null && status.usedS > 0 ? <span>{formatBusinessDuration(status.usedS, day)} trabalhadas · sem previsto</span> : null;
  const width = Math.min(100, Math.round(effort.ratio * 100));
  return (
    <span className="inline-flex items-center gap-1.5" title={`${formatBusinessDuration(effort.usedS, day)} de ${formatBusinessDuration(effort.estimateS, day)} úteis em Em andamento`}>
      <span className="relative inline-block h-1.5 w-16 overflow-hidden rounded-full bg-muted" aria-hidden>
        <span className={cn("absolute inset-y-0 start-0 rounded-full", effort.tone === "over" ? "bg-destructive" : effort.tone === "warning" ? "bg-warning" : "bg-primary")} style={{ width: `${width}%` }} />
      </span>
      <span className={cn("tabular-nums", effort.tone === "over" ? "font-medium text-destructive" : effort.tone === "warning" ? "text-warning" : undefined)}>
        {effort.tone === "over" ? `+${formatBusinessDuration(effort.overS, day)} além do previsto` : `${Math.round(effort.ratio * 100)}% do previsto`}
      </span>
    </span>
  );
}

export function NowPanel({
  members,
  calendar: serialized,
  measuredAt,
  agentHref,
  ticketHref,
  compact = false,
}: {
  members: NowMember[];
  calendar: SerializedCalendar;
  measuredAt: string;
  agentHref: Record<number, string>;
  ticketHref: Record<number, string>;
  // Página do agente: uma pessoa só, sem o resumo do setor.
  compact?: boolean;
}) {
  const calendar = useCalendar(serialized);
  const now = useNow(1000, measuredAt);
  const day = businessDaySeconds(calendar);

  const rows = members.map((member) => {
    const current = member.current ? liveBudget(member.current.budget, calendar, now) : null;
    const others = member.others.map((budget) => liveBudget(budget, calendar, now));
    return { member, current, counts: countSignals(current ? [current, ...others] : others) };
  });
  // Quem está em atendimento primeiro; depois quem tem chamado aberto; por fim quem está livre.
  const ordered = [...rows].sort(
    (a, b) => Number(Boolean(b.current)) - Number(Boolean(a.current)) || b.member.open - a.member.open || a.member.name.localeCompare(b.member.name, "pt-BR"),
  );
  const working = rows.filter((row) => row.current).length;
  const total = rows.reduce<BudgetCounts>((sum, row) => ({ overdue: sum.overdue + row.counts.overdue, over: sum.over + row.counts.over, risk: sum.risk + row.counts.risk }), { overdue: 0, over: 0, risk: 0 });
  const summary = signalsText(total);
  // Quem não tem chamado nenhum vira uma linha só (a linha dele diria só "nenhum chamado em andamento").
  const isIdle = (row: (typeof rows)[number]) => !row.member.current && row.member.open === 0;
  const listed = compact ? ordered : ordered.filter((row) => !isIdle(row));
  const idleNames = compact ? [] : ordered.filter(isIdle).map((row) => row.member.name.split(/\s+/)[0]);
  const idleList = idleNames.length <= 1 ? idleNames.join("") : `${idleNames.slice(0, -1).join(", ")} e ${idleNames[idleNames.length - 1]}`;

  return (
    <section className="min-w-0 space-y-3" aria-label="Agora no setor">
      {!compact && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <span className="relative flex size-2" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60 motion-reduce:hidden" />
              <span className="relative inline-flex size-2 rounded-full bg-primary" />
            </span>
            Agora no setor
          </h3>
          <p className="text-xs text-muted-foreground">
            {working} de {rows.length} {rows.length === 1 ? "agente" : "agentes"} em atendimento
            {summary ? (
              <>
                {" · "}
                <span className={cn("font-medium", summary.tone === "danger" ? "text-destructive" : "text-warning")}>{summary.text}</span>
              </>
            ) : (
              " · nenhum prazo estourado ou em risco"
            )}
          </p>
        </div>
      )}
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Ninguém da equipe neste setor.</p>
      ) : listed.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Ninguém em atendimento agora. {idleList} {idleNames.length === 1 ? "está" : "estão"} sem chamado.
        </p>
      ) : (
        <ul className={LIST_CLASS}>
          {listed.map(({ member, current, counts }) => {
            const signals = signalsText(counts);
            return (
              <li key={member.id} className="flex flex-col gap-1 px-4 py-3 md:flex-row md:items-center md:gap-4">
                <div className="min-w-0 md:w-44 md:shrink-0">
                  {compact ? (
                    <span className="block truncate text-sm font-medium text-foreground">{member.current ? "Em atendimento agora" : "Sem chamado em andamento"}</span>
                  ) : (
                    <Link href={agentHref[member.id] ?? "#"} className="block truncate rounded-sm text-sm font-medium text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                      {member.name}
                    </Link>
                  )}
                  <span className="block text-xs text-muted-foreground">
                    {member.open} {member.open === 1 ? "aberto" : "abertos"}
                    {member.paused > 0 && ` · ${member.paused} em pausa`}
                  </span>
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  {member.current && current ? (
                    <>
                      <Link
                        href={ticketHref[member.current.id] ?? "#"}
                        className="block truncate rounded-sm text-sm text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        title={member.current.title}
                      >
                        {member.current.title}
                      </Link>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <TicketNumber number={member.current.number} />
                        {current.stepElapsedMs !== null && (
                          <span className="font-medium text-foreground tabular-nums" title="Tempo corrido desde que entrou em Em andamento">
                            em andamento há {formatDuration(current.stepElapsedMs / 1000, true)}
                          </span>
                        )}
                        <EffortMini status={current} day={day} />
                        {current.deadline && (
                          <span className={cn("tabular-nums", current.deadline.tone === "overdue" ? "font-medium text-destructive" : current.deadline.tone === "soon" ? "text-warning" : undefined)}>
                            {deadlineText(current, day)}
                          </span>
                        )}
                        {current.risk && <span className="text-warning">em risco</span>}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Nenhum chamado em andamento
                      {member.idleSince && <span className="tabular-nums"> · parado há {formatDuration((now.getTime() - Date.parse(member.idleSince)) / 1000)}</span>}
                    </p>
                  )}
                </div>
                {signals && (
                  <span className={cn("text-xs md:shrink-0 md:text-end", signals.tone === "danger" ? "font-medium text-destructive" : "text-warning")} title="Somando todos os chamados em atendimento desta pessoa">
                    {signals.text}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {listed.length > 0 && idleNames.length > 0 && (
        <p className="text-xs text-muted-foreground">
          <strong className="font-medium text-foreground">{idleNames.length} sem chamado:</strong> {idleList}.
        </p>
      )}
    </section>
  );
}
