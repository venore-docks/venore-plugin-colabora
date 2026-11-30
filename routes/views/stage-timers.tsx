"use client";

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import type { StageTimers } from "../../contracts/types";
import { formatDuration } from "../../shared/stage-timers";

// Cronômetros por etapa (v1.15.0). Só a equipe recebe `timers`: o gestor vê todas as etapas e o total; o responsável,
// só as etapas do trabalho dele (o servidor já filtra, aqui só se mostra). Recolhido por padrão (é consulta, não
// ação), com a etapa em curso e o tempo dela no resumo. A etapa em curso conta ao vivo.
export function StageTimersPanel({ timers }: { timers: StageTimers }) {
  const [elapsed, setElapsed] = useState(0);
  const running = timers.rows.find((row) => row.running);

  useEffect(() => {
    if (!running) return;
    const start = Date.now();
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const live = (row: { seconds: number; running: boolean }) => (row.running ? row.seconds + elapsed : row.seconds);

  return (
    <details className="group rounded-lg border bg-card">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        <Timer className="size-4 text-muted-foreground" aria-hidden />
        Cronômetros
        {running && (
          <span className="text-xs font-normal text-muted-foreground tabular-nums">
            {running.label} · {formatDuration(live(running), true)}
          </span>
        )}
        <span aria-hidden className="ms-auto text-xs font-normal text-muted-foreground group-open:hidden">
          Ver
        </span>
        <span aria-hidden className="ms-auto hidden text-xs font-normal text-muted-foreground group-open:inline">
          Fechar
        </span>
      </summary>
      <div className="space-y-2 border-t px-3 py-3">
        <ul className="space-y-1.5" aria-label="Tempo em cada etapa">
          {timers.rows.map((row) => (
            <li key={row.step} className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-foreground">
                {row.label}
                {row.running && <span className="ms-1.5 text-xs text-muted-foreground">em curso</span>}
              </span>
              <span className="font-medium text-foreground tabular-nums">{formatDuration(live(row), row.running)}</span>
            </li>
          ))}
        </ul>
        {timers.total !== null && (
          <p className="flex items-baseline justify-between gap-3 border-t pt-2 text-sm font-semibold text-foreground">
            <span>Total do chamado</span>
            <span className="tabular-nums">{formatDuration(timers.total + (running ? elapsed : 0))}</span>
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {timers.scope === "all" ? "Tempo corrido, do histórico do chamado. Só a equipe vê os cronômetros." : "Você vê só as etapas do seu atendimento. Tempo corrido."}
        </p>
      </div>
    </details>
  );
}
