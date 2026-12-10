"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "@venore/plugin-sdk/ui";
import type { TvTicketSummary } from "../../../features/get-tv-board/types";
import type { BusinessCalendar } from "../../../shared/business-hours";
import { elapsedSince } from "../../../shared/format";
import { formatDuration } from "../../../shared/stage-timers";
import { badgeLabel, cardAlert, type TvCard } from "../../../shared/tv-board";
import { FLOW_BADGE } from "../../public/palette";

// Resumo de um chamado, só leitura (clique no cartão). Só mensagens públicas: a TV é vista por quem passa. Fecha com Esc,
// clicando fora, no botão, ou sozinho em 60 s (a barra do rodapé mostra o tempo que falta).
const AUTO_CLOSE_S = 60;

function when(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export function TvTicketModal({ card, calendar, onClose }: { card: TvCard; calendar: BusinessCalendar; onClose: () => void }) {
  const [summary, setSummary] = useState<TvTicketSummary | null>(null);
  const [error, setError] = useState(false);
  const [left, setLeft] = useState(AUTO_CLOSE_S);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/colabora/tv/ticket?id=${card.id}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as { data?: TvTicketSummary } | null;
        if (cancelled) return;
        if (response.ok && body?.data) setSummary(body.data);
        else setError(true);
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [card.id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const id = window.setInterval(() => setLeft((value) => value - 1), 1000);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearInterval(id);
    };
  }, [onClose]);

  useEffect(() => {
    if (left <= 0) onClose();
  }, [left, onClose]);

  // O sinal (vencido, em risco) vem das mesmas regras do cartão, com o prazo e o previsto do chamado.
  const alert = useMemo(() => cardAlert({ ...card, budget: summary?.budget ?? card.budget }, calendar, new Date()), [card, summary, calendar]);
  const budget = summary?.budget ?? card.budget;

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-background/80 backdrop-blur-sm" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Chamado ${card.number}`}
        onClick={(event) => event.stopPropagation()}
        className="flex flex-col overflow-hidden bg-card text-foreground shadow-2xl"
        style={{ width: "46cqw", maxHeight: "96%", borderRadius: "1.6cqw", padding: "1.8cqw 2.2cqw 0" }}
      >
        {alert.kind === "late" || alert.kind === "risk" ? (
          <p className={cn("font-semibold", alert.kind === "late" ? "bg-destructive/15 text-destructive" : "bg-warning/15 text-warning")} style={{ margin: "-.4cqw 0 1.2cqw", padding: ".7cqw 1.2cqw", borderRadius: ".8cqw", fontSize: "1.4cqw" }}>
            {alert.kind === "late" ? `Prazo ${alert.text}` : `Atenção: ${alert.text}`}
          </p>
        ) : null}
        <div className="flex items-center" style={{ gap: "1.2cqw" }}>
          <span className="inline-flex items-center rounded-full bg-muted font-semibold" style={{ gap: ".45em", fontSize: "1.25cqw", padding: ".15em .7em .15em .55em" }}>
            <span aria-hidden className={cn("rounded-full", FLOW_BADGE[card.color].dot)} style={{ width: ".55em", height: ".55em" }} />
            {badgeLabel(card.stateLabel)}
          </span>
          <span className="text-muted-foreground tabular-nums" style={{ fontSize: "1.3cqw" }}>
            #{card.number}
          </span>
          <button type="button" onClick={onClose} className="ms-auto rounded-md border text-muted-foreground" style={{ fontSize: "1.1cqw", padding: ".4cqw 1cqw" }}>
            Fechar (Esc)
          </button>
        </div>
        <h3 className="font-semibold leading-tight tracking-tight" style={{ fontSize: "2.3cqw", margin: "1cqw 0 1.1cqw" }}>
          {card.title}
        </h3>
        {summary ? (
          <>
            <dl className="grid grid-cols-3 border-b" style={{ gap: "1cqw 2cqw", paddingBottom: "1.1cqw" }}>
              {[
                ["Solicitante", summary.requesterName ?? "—"],
                ["Setor", summary.groupName],
                ["Responsável", summary.ownerName ?? "sem responsável"],
                ["Aberto", `${when(summary.createdAt, calendar.timezone)} (${elapsedSince(summary.createdAt)})`],
                ["Prazo de entrega", summary.deadline ? when(summary.deadline, calendar.timezone) : "—"],
                ["Previsto · trabalhado", budget?.estimateLabel ? `${budget.estimateLabel}${budget.usedS !== null ? ` · ${formatDuration(budget.usedS)}` : ""}` : "—"],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="uppercase tracking-wider text-muted-foreground" style={{ fontSize: "1cqw" }}>
                    {label}
                  </dt>
                  <dd style={{ fontSize: "1.4cqw", marginTop: ".2cqw" }}>{value}</dd>
                </div>
              ))}
            </dl>
            {summary.request && (
              <>
                <h4 className="uppercase tracking-wider text-muted-foreground" style={{ fontSize: "1cqw", margin: "1.1cqw 0 .4cqw" }}>
                  Pedido
                </h4>
                <p className="text-muted-foreground" style={{ fontSize: "1.3cqw", lineHeight: 1.4 }}>
                  {summary.request}
                </p>
              </>
            )}
            {summary.activities.length > 0 && (
              <>
                <h4 className="uppercase tracking-wider text-muted-foreground" style={{ fontSize: "1cqw", margin: "1.1cqw 0 .4cqw" }}>
                  Últimas atividades
                </h4>
                <ul className="grid text-muted-foreground" style={{ gap: ".4cqw", fontSize: "1.2cqw" }}>
                  {summary.activities.map((activity, index) => (
                    <li key={`${activity.at}-${index}`}>
                      <time className="text-muted-foreground/70" style={{ marginInlineEnd: ".8cqw" }}>
                        {elapsedSince(activity.at)}
                      </time>
                      <b className="font-semibold text-foreground">{activity.author}</b>: {activity.text}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <p className="text-muted-foreground" style={{ fontSize: "1.3cqw", paddingBottom: "1.2cqw" }} role="status">
            {error ? "Não foi possível carregar o resumo agora." : "Carregando…"}
          </p>
        )}
        <footer className="relative border-t text-muted-foreground/70" style={{ margin: "1.2cqw -2.2cqw 0", padding: ".8cqw 2.2cqw", fontSize: "1.1cqw" }}>
          <span aria-hidden className="absolute start-0 top-0 h-px bg-primary transition-[width] duration-1000 ease-linear" style={{ width: `${Math.max(0, (left / AUTO_CLOSE_S) * 100)}%` }} />
          Somente leitura · fecha sozinho em {Math.max(0, left)} s
        </footer>
      </div>
    </div>
  );
}
