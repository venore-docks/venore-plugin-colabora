"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Loader2, Search, X } from "lucide-react";
import { cn, Dialog, DialogContent, DialogDescription, DialogTitle } from "@venore/plugin-sdk/ui";
import type { SearchHit, TicketFilter } from "../../index";
import { FIND_MAX_LENGTH, highlightParts, isSearchable, parseFindQuery, type TextPart } from "../../shared/ticket-find";
import { surfaceFor, type SurfaceKey } from "../../shared/routes";
import { FLOW_BADGE } from "../public/palette";
import { searchTicketsAction } from "../public/actions";

// Busca de chamados (v1.37.0): botão no cabeçalho do Colabora que abre uma paleta (Ctrl K, ⌘ K ou "/"). Acha por número
// (#37117, 371…), por título e, para a equipe, pelo nome do solicitante ou do responsável. O servidor só devolve o que a
// pessoa pode abrir. Enter abre o chamado; ↑ ↓ navegam; Esc fecha.
const RECENT_KEY = "colabora.search.recent";
const DEBOUNCE_MS = 220;
const FILTERS: { key: TicketFilter; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "open", label: "Em aberto" },
  { key: "closed", label: "Finalizados" },
];

function readRecent(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string").slice(0, 4) : [];
  } catch {
    return [];
  }
}

function saveRecent(term: string): string[] {
  const next = [term, ...readRecent().filter((item) => item !== term)].slice(0, 4);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // navegação privada / cota cheia: a busca segue sem lembrar
  }
  return next;
}

function Marked({ parts }: { parts: TextPart[] }) {
  return (
    <>
      {parts.map((part, index) =>
        part.match ? (
          <mark key={index} className="rounded-sm bg-warning-soft px-0.5 text-foreground">
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

const DATE = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

export function TicketSearch({ surfaceKey, isStaff }: { surfaceKey: SurfaceKey; isStaff: boolean }) {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const sequence = useRef(0);
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<TicketFilter>("all");
  // Último resultado que chegou e para qual busca (`key`): enquanto a busca atual não chegou, segue mostrando o anterior.
  const [settled, setSettled] = useState<{ key: string; hits: SearchHit[]; recentOnly: boolean; error: string | null } | null>(null);
  const [selected, setSelected] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [opening, setOpening] = useState<string | null>(null);

  const query = parseFindQuery(term);
  const searchable = isSearchable(query);
  const highlightTerms = query.digits ? [query.digits] : query.words;
  const key = `${query.raw}\u0000${filter}`;
  const loading = searchable && settled?.key !== key;
  const hits = searchable && settled ? settled.hits : [];
  const recentOnly = settled?.recentOnly ?? false;
  const error = searchable && settled?.key === key ? settled.error : null;

  const show = useCallback(() => {
    setRecent(readRecent());
    setOpen(true);
  }, []);

  // Atalhos: Ctrl K / ⌘ K em qualquer lugar; "/" quando a pessoa não está digitando em um campo.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target?.isContentEditable || (target ? ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) : false);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
        setRecent(readRecent());
      } else if (event.key === "/" && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        show();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [show]);

  // Busca ao digitar (com espera) e ao trocar o filtro. A resposta de uma busca antiga nunca sobrescreve a mais nova.
  useEffect(() => {
    if (!open || !searchable) return;
    const mine = ++sequence.current;
    const timer = window.setTimeout(async () => {
      const result = await searchTicketsAction(query.raw, filter);
      if (mine !== sequence.current) return;
      setSelected(0);
      setSettled(
        result.ok
          ? { key: `${query.raw}\u0000${filter}`, hits: result.data.hits, recentOnly: result.data.recentOnly, error: null }
          : { key: `${query.raw}\u0000${filter}`, hits: [], recentOnly: false, error: result.error },
      );
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [open, query.raw, searchable, filter]);

  function close(next: boolean) {
    setOpen(next);
    if (!next) {
      setTerm("");
      setSettled(null);
      setOpening(null);
      sequence.current += 1;
    }
  }

  function openHit(hit: SearchHit) {
    if (query.raw) setRecent(saveRecent(query.raw));
    setOpening(hit.number);
    router.push(surfaceFor(surfaceKey).detail(hit.number));
    // A paleta fecha quando a tela nova chega (a moldura se desmonta ao trocar de página); por segurança, também aqui.
    window.setTimeout(() => close(false), 1500);
  }

  function onInputKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (hits.length) setSelected((value) => (value + 1) % hits.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (hits.length) setSelected((value) => (value - 1 + hits.length) % hits.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const hit = hits[selected];
      if (hit && !loading) openHit(hit);
    }
  }

  useEffect(() => {
    document.getElementById(`${listId}-${selected}`)?.scrollIntoView({ block: "nearest" });
  }, [selected, listId]);

  const placeholder = isStaff ? "Número, título ou nome da pessoa" : "Número ou título do chamado";

  return (
    <>
      <button
        type="button"
        onClick={show}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K"
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-md border bg-background px-2.5 text-sm text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:min-w-56 sm:px-3"
      >
        <Search aria-hidden className="size-4 shrink-0" />
        <span className="hidden flex-1 text-start sm:inline">{isStaff ? "Buscar chamado ou pessoa" : "Buscar chamado"}</span>
        <span className="sr-only sm:hidden">Buscar chamado</span>
        <kbd className="hidden rounded border border-b-2 bg-card px-1.5 font-mono text-[0.6875rem] text-muted-foreground lg:inline">Ctrl K</kbd>
      </button>

      <Dialog open={open} onOpenChange={close}>
        <DialogContent
          showCloseButton={false}
          className="top-[8%] flex max-h-[min(36rem,84dvh)] translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:top-[14%] sm:max-w-2xl"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
        >
          <DialogTitle className="sr-only">Buscar chamados</DialogTitle>
          <DialogDescription className="sr-only">Digite o número, parte do título{isStaff ? " ou o nome da pessoa" : ""}. Use as setas e Enter para abrir.</DialogDescription>

          <div className="flex h-14 items-center gap-3 border-b px-4">
            <Search aria-hidden className="size-[1.125rem] shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              value={term}
              onChange={(event) => setTerm(event.target.value.slice(0, FIND_MAX_LENGTH))}
              onKeyDown={onInputKey}
              role="combobox"
              aria-expanded={hits.length > 0}
              aria-controls={listId}
              aria-activedescendant={hits.length > 0 ? `${listId}-${selected}` : undefined}
              aria-autocomplete="list"
              autoComplete="off"
              spellCheck={false}
              placeholder={placeholder}
              className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
            />
            {loading ? (
              <Loader2 aria-label="Buscando" className="size-4 shrink-0 animate-spin text-muted-foreground" />
            ) : (
              term && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => {
                    setTerm("");
                    inputRef.current?.focus();
                  }}
                  className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <X aria-hidden className="size-4" />
                </button>
              )
            )}
            <kbd className="hidden rounded border border-b-2 bg-card px-1.5 font-mono text-[0.6875rem] text-muted-foreground sm:inline">Esc</kbd>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto px-4 pt-3 pb-2 [scrollbar-width:none]">
            {FILTERS.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={filter === item.key}
                onClick={() => {
                  setFilter(item.key);
                  inputRef.current?.focus();
                }}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-xs whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  filter === item.key ? "border-transparent bg-foreground font-medium text-background" : "text-muted-foreground hover:border-foreground/25 hover:text-foreground",
                )}
              >
                {item.label}
              </button>
            ))}
            <span className="ms-auto hidden shrink-0 ps-3 text-xs text-muted-foreground sm:inline">{isStaff ? "Chamados que você enxerga" : "Seus chamados"}</span>
          </div>

          <div id={listId} role="listbox" aria-label="Resultados" className="min-h-28 flex-1 overflow-y-auto px-2 pb-2">
            {!searchable ? (
              <Hints recent={recent} isStaff={isStaff} onPick={(value) => setTerm(value)} />
            ) : error ? (
              <p role="alert" className="px-3 py-8 text-center text-sm text-destructive">
                {error}
              </p>
            ) : hits.length === 0 && !loading ? (
              <EmptyResult term={query.raw} isStaff={isStaff} filter={filter} onPick={(value) => setTerm(value)} onAll={() => setFilter("all")} />
            ) : (
              <>
                <p className="px-2 pt-2 pb-1 text-[0.6875rem] font-semibold tracking-wide text-muted-foreground uppercase">{query.digits ? "Pelo número" : "Chamados"}</p>
                {hits.map((hit, index) => (
                  <button
                    key={hit.id}
                    id={`${listId}-${index}`}
                    type="button"
                    role="option"
                    aria-selected={index === selected}
                    onMouseMove={() => index !== selected && setSelected(index)}
                    onClick={() => openHit(hit)}
                    className={cn(
                      "group flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-start transition-colors focus-visible:outline-none",
                      index === selected ? "bg-accent" : "hover:bg-muted",
                      loading && "opacity-60",
                    )}
                  >
                    <span className={cn("w-16 shrink-0 text-sm font-medium tabular-nums", index === selected ? "text-foreground" : "text-muted-foreground")}>
                      <Marked parts={highlightParts(`#${hit.number}`, query.digits ? [query.digits] : [])} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        <Marked parts={highlightParts(hit.title, highlightTerms)} />
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        <Marked parts={highlightParts([hit.group, hit.requesterName, DATE.format(new Date(hit.updatedAt))].filter(Boolean).join(" · "), highlightTerms)} />
                      </span>
                    </span>
                    <span className="hidden shrink-0 items-center gap-1.5 rounded-full border bg-card px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-foreground sm:inline-flex">
                      <span aria-hidden className={cn("size-1.5 rounded-full", FLOW_BADGE[hit.stateColor].dot)} />
                      {hit.stateLabel}
                    </span>
                    {opening === hit.number ? (
                      <Loader2 aria-label="Abrindo" className="size-4 shrink-0 animate-spin text-muted-foreground" />
                    ) : (
                      <CornerDownLeft aria-hidden className={cn("size-4 shrink-0 text-muted-foreground", index === selected ? "opacity-100" : "opacity-0")} />
                    )}
                  </button>
                ))}
                {recentOnly && hits.length > 0 && !loading && (
                  <p className="px-3 pt-3 pb-1 text-xs text-muted-foreground">Busca por texto nos chamados mais recentes. Para um chamado antigo, digite o número.</p>
                )}
              </>
            )}
          </div>

          <div className="hidden items-center gap-4 border-t bg-muted/40 px-4 py-2 text-xs text-muted-foreground sm:flex">
            <span>
              <kbd className="font-mono">↑ ↓</kbd> navegar
            </span>
            <span>
              <kbd className="font-mono">Enter</kbd> abrir
            </span>
            <span>
              <kbd className="font-mono">Esc</kbd> fechar
            </span>
            <span className="ms-auto tabular-nums" aria-live="polite">
              {searchable && !loading && !error ? (hits.length === 1 ? "1 resultado" : `${hits.length} resultados`) : ""}
            </span>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Hints({ recent, isStaff, onPick }: { recent: string[]; isStaff: boolean; onPick: (value: string) => void }) {
  return (
    <div className="space-y-4 px-2 py-3">
      {recent.length > 0 && (
        <div className="space-y-1">
          <p className="text-[0.6875rem] font-semibold tracking-wide text-muted-foreground uppercase">Buscas recentes</p>
          <div className="flex flex-wrap gap-1.5">
            {recent.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => onPick(item)}
                className="rounded-full border px-3 py-1 text-xs text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        Digite o <strong className="font-medium text-foreground">número</strong> (por exemplo #37117 ou só 371), parte do <strong className="font-medium text-foreground">título</strong>
        {isStaff ? (
          <>
            {" "}
            ou o <strong className="font-medium text-foreground">nome</strong> de quem pediu ou de quem atende.
          </>
        ) : (
          "."
        )}
      </p>
    </div>
  );
}

function EmptyResult({ term, isStaff, filter, onPick, onAll }: { term: string; isStaff: boolean; filter: TicketFilter; onPick: (value: string) => void; onAll: () => void }) {
  return (
    <div className="grid justify-items-center gap-1 px-6 py-9 text-center">
      <span className="mb-1 grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground">
        <Search aria-hidden className="size-5" />
      </span>
      <p className="text-sm font-semibold text-foreground">Nenhum chamado para “{term}”</p>
      <p className="text-sm text-muted-foreground">
        {filter !== "all" ? (
          <>
            Nada com esse filtro.{" "}
            <button type="button" onClick={onAll} className="font-medium text-foreground underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              Buscar em todos
            </button>
          </>
        ) : (
          <>Confira o número ou tente outra parte do título{isStaff ? " ou o nome da pessoa" : ""}.</>
        )}
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-1.5">
        {["#37117", "impressora"].map((example) => (
          <button key={example} type="button" onClick={() => onPick(example)} className="rounded-full border border-dashed px-3 py-1 text-xs text-muted-foreground hover:border-solid hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            {example}
          </button>
        ))}
      </div>
    </div>
  );
}
