"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@venore/plugin-sdk/ui";
import type { TvBoardData } from "../../../features/get-tv-board/types";
import { deserializeCalendar, type BusinessCalendar } from "../../../shared/business-hours";
import { FLOW_BADGE } from "../../public/palette";
import {
  SCALE_MAX,
  SCALE_MIN,
  SCALE_STEP,
  TV_BUCKETS,
  alertCounts,
  badgeLabel,
  bucketCards,
  cardAlert,
  settleScale,
  sortTvCards,
  type ScaleState,
  type TvBucketKey,
  type TvCard,
} from "../../../shared/tv-board";
import { TvTicketModal } from "./tv-ticket-modal";

// O quadro da TV (v1.39.0): tela cheia, só leitura. Busca o quadro de 30 em 30 s (a rota confere o aparelho pareado a cada
// chamada, então PIN renovado derruba a TV na busca seguinte). Falha de rede mantém o último quadro bom e avisa.
// Tamanhos em cqw (a raiz é um container): a tela escala igual em 1080p e 4K. Cada bucket acha a maior escala em que
// TODOS os cartões cabem sem rolar (useFit); as larguras dos buckets nunca mudam.

const POLL_MS = 30_000;
const STALE_MS = 75_000;
const NIGHT_HOUR = 4;
const RELOAD_AFTER_MS = 6 * 60 * 60 * 1000;

const BUCKET_WIDTH: Record<TvBucketKey, string> = { decisao: "1fr", atendimento: "1.7fr", retorno: "1fr" };

function useTick(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

// Procura, de SCALE_MAX para baixo, a primeira escala em que o conteúdo cabe sem rolar; `settleScale` decide quando
// mostrá-la (encolhe na hora, só cresce depois de alguns minutos estáveis).
function useFit(signature: string) {
  const ref = useRef<HTMLUListElement>(null);
  const state = useRef<ScaleState | null>(null);
  const run = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    let wanted = SCALE_MIN;
    for (let scale = SCALE_MAX; scale >= SCALE_MIN - 1e-9; scale -= SCALE_STEP) {
      el.style.setProperty("--s", scale.toFixed(2));
      if (el.scrollHeight <= el.clientHeight + 1) {
        wanted = scale;
        break;
      }
    }
    // Ao medir de novo depois de um tempo parado, o próximo passo pode crescer.
    state.current = settleScale(state.current, wanted, Date.now());
    el.style.setProperty("--s", state.current.scale.toFixed(2));
  }, []);

  useLayoutEffect(() => {
    run();
  }, [run, signature]);

  useEffect(() => {
    const el = ref.current;
    const observer = typeof ResizeObserver === "undefined" || !el ? null : new ResizeObserver(() => run());
    if (observer && el) observer.observe(el);
    void document.fonts?.ready.then(run);
    const id = window.setInterval(run, POLL_MS);
    return () => {
      observer?.disconnect();
      window.clearInterval(id);
    };
  }, [run]);

  return ref;
}

function Lamp({ kind }: { kind: "late" | "risk" | "ok" }) {
  return <span aria-hidden className={cn("inline-block shrink-0 rounded-full", kind === "late" ? "bg-destructive motion-safe:animate-pulse" : kind === "risk" ? "bg-warning" : "bg-success")} style={{ width: ".9cqw", height: ".9cqw" }} />;
}

function Clock({ now }: { now: number }) {
  const label = useMemo(() => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(now)), [now]);
  return (
    <span className="font-semibold tabular-nums leading-none tracking-tight" style={{ fontSize: "1.35cqw" }} suppressHydrationWarning>
      {label}
    </span>
  );
}

function CardView({ card, calendar, now, onOpen }: { card: TvCard; calendar: BusinessCalendar; now: Date; onOpen: (card: TvCard) => void }) {
  const alert = cardAlert(card, calendar, now);
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(card)}
        className="relative block w-full overflow-hidden bg-card text-start outline-none focus-visible:bg-primary/15"
        style={{ borderRadius: ".9em", padding: "1em 1.2em 1.05em" }}
      >
        {alert.kind === "late" && <span aria-hidden className="pointer-events-none absolute inset-0 bg-destructive/25 motion-safe:animate-pulse" />}
        {alert.kind === "risk" && <span aria-hidden className="pointer-events-none absolute inset-0 bg-warning/15" />}
        {alert.kind === "fresh" && <span aria-hidden className="pointer-events-none absolute inset-0 bg-chart-2/20 motion-safe:animate-pulse" />}
        <span className="relative flex items-center justify-between" style={{ gap: ".8em" }}>
          <span className="inline-flex items-center whitespace-nowrap rounded-full bg-muted font-semibold text-foreground" style={{ gap: ".45em", fontSize: ".95em", padding: ".15em .7em .15em .55em" }}>
            <span aria-hidden className={cn("shrink-0 rounded-full", FLOW_BADGE[card.color].dot)} style={{ width: ".55em", height: ".55em" }} />
            {badgeLabel(card.stateLabel)}
          </span>
          <span className="text-muted-foreground tabular-nums" style={{ fontSize: ".95em" }}>
            #{card.number}
          </span>
        </span>
        <span className="relative block truncate font-medium text-foreground" style={{ fontSize: "1.15em", lineHeight: 1.25, marginTop: ".75em" }}>
          {card.title}
        </span>
        <span className="relative flex justify-between whitespace-nowrap text-muted-foreground" style={{ gap: ".8em", marginTop: ".55em", fontSize: ".95em" }}>
          <span className="truncate">{card.ownerName ?? "sem responsável"}</span>
          <span className={cn("shrink-0 font-bold", alert.kind === "late" ? "text-destructive" : alert.kind === "risk" ? "text-warning" : alert.kind === "fresh" ? "text-chart-2" : "font-normal")}>{alert.text}</span>
        </span>
      </button>
    </li>
  );
}

function Bucket({ bucket, cards, calendar, now, onOpen }: { bucket: (typeof TV_BUCKETS)[number]; cards: TvCard[]; calendar: BusinessCalendar; now: Date; onOpen: (card: TvCard) => void }) {
  const signature = cards.map((card) => card.id).join(",");
  const ref = useFit(signature);
  return (
    <section className="flex min-h-0 min-w-0 flex-col bg-muted/30" style={{ borderRadius: "1.3cqw", padding: "1.9cqw" }} aria-label={bucket.label}>
      <header className="flex items-baseline" style={{ gap: "1cqw", paddingBottom: "1.6cqw" }}>
        <h2 className="font-semibold leading-tight text-foreground" style={{ fontSize: "1.45cqw" }}>
          {bucket.label}
          <small className="block font-normal text-muted-foreground" style={{ fontSize: ".95cqw", marginTop: ".25cqw" }}>
            {bucket.hint}
          </small>
        </h2>
        <span className="ms-auto font-semibold leading-none tabular-nums tracking-tighter text-foreground" style={{ fontSize: "3.2cqw" }}>
          {cards.length}
        </span>
      </header>
      <ul
        ref={ref}
        className="grid min-h-0 flex-1 content-start overflow-hidden"
        style={{ fontSize: "calc(var(--s, 1) * 1cqw)", gridTemplateColumns: "repeat(auto-fill, minmax(18em, 1fr))", gap: "1.1em" }}
      >
        {cards.map((card) => (
          <CardView key={card.id} card={card} calendar={calendar} now={now} onOpen={onOpen} />
        ))}
      </ul>
      {cards.length === 0 && (
        <p className="text-muted-foreground" style={{ fontSize: "1.2cqw" }}>
          Nenhum chamado.
        </p>
      )}
    </section>
  );
}

export function TvBoard() {
  const [data, setData] = useState<TvBoardData | null>(null);
  const [okAt, setOkAt] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [open, setOpen] = useState<TvCard | null>(null);
  const loadedAt = useRef(0);
  const now = useTick(5000);
  const clock = useTick(1000);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/colabora/tv/board", { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      if (response.status === 401) {
        // Aparelho despareado (PIN renovado, tela apagada): volta ao teclado.
        window.location.reload();
        return;
      }
      const body = (await response.json().catch(() => null)) as { data?: TvBoardData; error?: string } | null;
      if (!response.ok || !body?.data) {
        setFailed(true);
        setMessage(body?.error ?? null);
        return;
      }
      setData(body.data);
      setOkAt(Date.now());
      setFailed(false);
      setMessage(null);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => void load(), POLL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [load]);

  // A TV não pode apagar a tela; e uma vez por noite recarrega a página para pegar versões novas.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const acquire = () => {
      void (navigator.wakeLock?.request("screen").then((sentinel) => (lock = sentinel)) ?? Promise.resolve()).catch(() => undefined);
    };
    loadedAt.current = Date.now();
    acquire();
    const onVisible = () => document.visibilityState === "visible" && acquire();
    document.addEventListener("visibilitychange", onVisible);
    const night = window.setInterval(() => {
      if (new Date().getHours() === NIGHT_HOUR && Date.now() - loadedAt.current > RELOAD_AFTER_MS) window.location.reload();
    }, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(night);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  const calendar = useMemo(() => (data ? deserializeCalendar(data.calendar) : null), [data]);
  const instant = useMemo(() => new Date(now), [now]);
  const sorted = useMemo(() => (data && calendar ? sortTvCards(data.cards, calendar, instant) : []), [data, calendar, instant]);
  const buckets = useMemo(() => bucketCards(sorted), [sorted]);
  const counts = useMemo(() => (data && calendar ? alertCounts(data.cards, calendar, instant) : { late: 0, risk: 0 }), [data, calendar, instant]);

  if (!data || !calendar) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground" style={{ fontSize: "1.6cqw" }} role="status">
        {failed ? (message ?? "Sem conexão. Tentando de novo…") : "Carregando o quadro…"}
      </div>
    );
  }

  const stale = failed || (okAt !== null && clock - okAt > STALE_MS);
  const seconds = okAt === null ? 0 : Math.max(0, Math.floor((clock - okAt) / 1000));
  const lastTime = okAt === null ? "" : new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(okAt));

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-none items-center" style={{ gap: "1.4cqw", padding: ".9cqw 2.6cqw .5cqw" }}>
        {data.brand.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.brand.logoUrl} alt={data.brand.name} className="w-auto object-contain" style={{ height: "1.9cqw" }} />
        )}
        <h1 className="font-semibold leading-tight tracking-tight text-foreground" style={{ fontSize: "1.35cqw" }}>
          {data.screen.name}
        </h1>
        <div className="ms-auto flex items-center text-muted-foreground" style={{ gap: "1.6cqw", fontSize: "1.2cqw" }}>
          {counts.late === 0 && counts.risk === 0 ? (
            <span className="inline-flex items-center text-success" style={{ gap: ".6cqw" }}>
              <Lamp kind="ok" /> Tudo no prazo
            </span>
          ) : (
            <>
              {counts.late > 0 && (
                <span className="inline-flex items-center" style={{ gap: ".6cqw" }}>
                  <Lamp kind="late" />
                  <b className="font-semibold leading-none text-foreground" style={{ fontSize: "1.5cqw" }}>
                    {counts.late}
                  </b>
                  {counts.late === 1 ? "vencido" : "vencidos"}
                </span>
              )}
              {counts.risk > 0 && (
                <span className="inline-flex items-center" style={{ gap: ".6cqw" }}>
                  <Lamp kind="risk" />
                  <b className="font-semibold leading-none text-foreground" style={{ fontSize: "1.5cqw" }}>
                    {counts.risk}
                  </b>
                  em risco
                </span>
              )}
            </>
          )}
          <span className="inline-flex items-center tabular-nums" style={{ gap: ".4cqw", fontSize: ".85cqw" }}>
            <span aria-hidden className={cn("rounded-full", stale ? "bg-warning" : "bg-success")} style={{ width: ".5cqw", height: ".5cqw" }} />
            {stale ? `sem atualizar há ${seconds} s` : `atualizado há ${seconds} s`}
          </span>
          <Clock now={clock} />
        </div>
      </header>
      {stale && (
        <p role="status" className="bg-warning/15 text-warning" style={{ margin: "0 2.6cqw .4cqw", padding: ".4cqw 1.1cqw", borderRadius: ".7cqw", fontSize: "1.1cqw" }}>
          Sem conexão. Mostrando os dados das {lastTime}; tentando de novo.
        </p>
      )}
      <main className="grid min-h-0 flex-1" style={{ gridTemplateColumns: TV_BUCKETS.map((bucket) => `minmax(0, ${BUCKET_WIDTH[bucket.key]})`).join(" "), gap: "1.8cqw", padding: ".6cqw 2.6cqw 2.4cqw" }}>
        {TV_BUCKETS.map((bucket) => (
          <Bucket key={bucket.key} bucket={bucket} cards={buckets[bucket.key]} calendar={calendar} now={instant} onOpen={setOpen} />
        ))}
      </main>
      {open && <TvTicketModal card={open} calendar={calendar} onClose={() => setOpen(null)} />}
    </div>
  );
}
