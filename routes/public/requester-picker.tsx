"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, UserRound, UserRoundPlus, X } from "lucide-react";
import { Button, Input } from "@venore/plugin-sdk/ui";
import type { RequesterOption } from "../../shared/requester-choice";
import { REQUESTER_SEARCH_MIN } from "../../shared/requester-choice";
import { searchRequestersAction } from "./actions";

const DEBOUNCE_MS = 300;

// "Abrir em nome de outra pessoa" (só para a equipe do setor). Recolhido por padrão: o caso comum é abrir para si.
// Escolhida a pessoa, ela vira a solicitante do chamado (o servidor confere de novo o setor e a conta).
export function RequesterPicker({ value, onChange }: { value: RequesterOption | null; onChange: (person: RequesterOption | null) => void }) {
  const [open, setOpen] = useState(false);
  const inputId = useId();
  const hintId = useId();

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/40 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <UserRound className="size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Em nome de</p>
            <p className="truncate text-sm font-medium text-foreground">
              {value.name}
              {value.email && value.email !== value.name && <span className="ms-1.5 font-normal text-muted-foreground">{value.email}</span>}
            </p>
          </div>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)} className="shrink-0">
          <X className="size-3.5" />
          Abrir para mim
        </Button>
      </div>
    );
  }

  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)} className="-ms-2 text-muted-foreground">
        <UserRoundPlus className="size-4" />
        Abrir em nome de outra pessoa
      </Button>
    );
  }

  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={inputId} className="text-sm font-medium text-foreground">
          Quem é a pessoa solicitante?
        </label>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
      <p id={hintId} className="text-xs text-muted-foreground">
        Ela acompanha o chamado, recebe os avisos e decide quando ele for concluído. Você continua vendo o chamado como equipe do setor.
      </p>
      <PeopleSearch inputId={inputId} hintId={hintId} onPick={(person) => onChange(person)} />
    </div>
  );
}

export function PeopleSearch({ inputId, hintId, onPick }: { inputId: string; hintId: string; onPick: (person: RequesterOption) => void }) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<RequesterOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Só vale a resposta da última busca (uma lenta não sobrescreve a mais nova).
  const latest = useRef(0);
  const searchable = term.trim().length >= REQUESTER_SEARCH_MIN;

  useEffect(() => {
    if (!searchable) return;
    const call = ++latest.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      const result = await searchRequestersAction(term);
      if (call !== latest.current) return;
      setLoading(false);
      if (result.ok) {
        setResults(result.data);
        setError(null);
      } else {
        setResults([]);
        setError(result.error);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [term, searchable]);

  const shown = searchable ? results : [];

  return (
    <div className="space-y-2">
      <div className="relative">
        <Input
          id={inputId}
          value={term}
          autoFocus
          autoComplete="off"
          placeholder="Nome ou e-mail"
          aria-describedby={hintId}
          onChange={(event) => setTerm(event.target.value)}
          onKeyDown={(event) => {
            // Enter aqui não pode avançar o wizard (o formulário inteiro é um <form>).
            if (event.key === "Enter") event.preventDefault();
          }}
          className="h-11 pe-9 text-base"
        />
        {loading && searchable && <Loader2 className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden />}
      </div>
      <div aria-live="polite">
        {error && searchable && <p className="text-sm text-destructive">{error}</p>}
        {!error && searchable && !loading && shown.length === 0 && <p className="text-sm text-muted-foreground">Ninguém encontrado com “{term.trim()}”.</p>}
      </div>
      {shown.length > 0 && (
        <ul className="divide-y rounded-md border">
          {shown.map((person) => (
            <li key={person.id}>
              <button
                type="button"
                onClick={() => onPick(person)}
                className="flex w-full items-center gap-2.5 px-3 py-2.5 text-start hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
              >
                <UserRound className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block truncate text-sm text-foreground">{person.name}</span>
                  {person.email && person.email !== person.name && <span className="block truncate text-xs text-muted-foreground">{person.email}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
