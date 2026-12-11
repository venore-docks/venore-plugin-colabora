"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, CircleAlert, Loader2, Search, Trash2, UserPlus } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Textarea } from "@venore/plugin-sdk/ui";
import type { ReportAccessData, ReportCandidate } from "../../../features/manage-report-access/types";
import { addReportViewerAction, addReportViewersAction, removeReportViewerAction, saveReportReaderAction, searchReportCandidatesAction } from "../actions";

function initials(name: string | null, email: string): string {
  const source = (name ?? email).trim();
  const parts = source.split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : source.slice(0, 2)).toUpperCase();
}

function Avatar({ name, email }: { name: string | null; email: string }) {
  return (
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
      {initials(name, email)}
    </span>
  );
}

function Person({ name, email, trailing }: { name: string | null; email: string; trailing: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <Avatar name={name} email={email} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{name ?? email}</p>
        {name && <p className="truncate text-xs text-muted-foreground">{email}</p>}
      </div>
      {trailing}
    </li>
  );
}

// Uma ação principal: buscar a pessoa do portal e dar a flag com um clique. Colar vários e-mails fica recolhido.
export function ReportAccessManager({ data }: { data: ReportAccessData }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ReportCandidate[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const [readerEmail, setReaderEmail] = useState(data.readerEmail);
  // Só a última busca vale (digitação rápida não deixa resposta antiga sobrescrever a nova).
  const latest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { reader } = data;
  const empty = reader !== null && reader.readableSectors === 0;
  const readerProblem = data.readerError !== null || empty;

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function onQueryChange(value: string) {
    setQuery(value);
    if (timer.current) clearTimeout(timer.current);
    const text = value.trim();
    const ticket = (latest.current += 1);
    if (text.length < 2) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(async () => {
      const result = await searchReportCandidatesAction(text);
      if (latest.current !== ticket) return;
      setSearching(false);
      if (!result.ok) return void toast.error(result.error);
      setResults(result.data);
    }, 300);
  }

  async function give(person: ReportCandidate) {
    setBusyId(person.id);
    const result = await addReportViewerAction(person.id);
    setBusyId(null);
    if (!result.ok) return void toast.error(result.error);
    toast.success(`${person.name ?? person.email} agora vê o Relatório Geral.`);
    setResults((previous) => previous?.map((entry) => (entry.id === person.id ? { ...entry, alreadyHas: true } : entry)) ?? null);
    startTransition(() => router.refresh());
  }

  function remove(actorId: string, label: string) {
    startTransition(async () => {
      const result = await removeReportViewerAction(actorId);
      if (!result.ok) return void toast.error(result.error);
      toast.success(`${label} não vê mais o Relatório Geral.`);
      setResults((previous) => previous?.map((entry) => (entry.id === actorId ? { ...entry, alreadyHas: false } : entry)) ?? null);
      startTransition(() => router.refresh());
    });
  }

  function addPasted() {
    startTransition(async () => {
      const result = await addReportViewersAction(pasted);
      if (!result.ok) return void toast.error(result.error);
      const { added, alreadyHave, notFound, invalid } = result.data;
      if (added.length > 0) toast.success(added.length === 1 ? "1 pessoa recebeu a flag." : `${added.length} pessoas receberam a flag.`);
      const notes = [alreadyHave.length > 0 && `Já tinham: ${alreadyHave.join(", ")}.`, notFound.length > 0 && `Sem conta aprovada no portal: ${notFound.join(", ")}.`, invalid.length > 0 && `Fora do formato de e-mail: ${invalid.join(", ")}.`].filter(Boolean);
      if (notes.length > 0) toast.warning(notes.join(" "));
      if (added.length > 0) setPasted("");
      startTransition(() => router.refresh());
    });
  }

  function saveReader() {
    startTransition(async () => {
      const result = await saveReportReaderAction(readerEmail);
      if (!result.ok) return void toast.error(result.error);
      toast.success(result.data === "" ? "Voltou a usar a conta da integração." : "Conta de leitura salva.");
      startTransition(() => router.refresh());
    });
  }

  return (
    <div className="space-y-4">
      {readerProblem && (
        <p className="flex items-start gap-2 rounded-md border border-warning/40 p-3 text-sm text-warning" role="alert">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {data.readerError ?? "A conta de leitura não tem acesso a nenhum setor no Zammad, então o relatório de quem tem a flag aparece vazio. Dê a ela acesso de leitura aos setores no Zammad (o plugin não altera permissões lá)."}
          </span>
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Quem vê o Relatório Geral ({data.viewers.length})</CardTitle>
          <p className="text-sm text-muted-foreground">Pessoas cadastradas no portal (o e-mail é o mesmo do Zammad). Elas abrem só a aba Relatório, com números por setor.</p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="Buscar por nome ou e-mail (mínimo 2 letras)" aria-label="Buscar pessoas do portal" className="ps-9" />
              {searching && <Loader2 className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden />}
            </div>
            {results !== null &&
              (results.length === 0 ? (
                <p className="text-sm text-muted-foreground">Ninguém encontrado. Só contas aprovadas no portal aparecem.</p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {results.map((person) => (
                    <Person
                      key={person.id}
                      name={person.name}
                      email={person.email}
                      trailing={
                        person.alreadyHas ? (
                          <Badge variant="secondary">
                            <Check aria-hidden />
                            Já vê
                          </Badge>
                        ) : (
                          <Button type="button" variant="outline" size="sm" disabled={busyId === person.id} onClick={() => give(person)}>
                            <UserPlus aria-hidden />
                            Dar acesso
                          </Button>
                        )
                      }
                    />
                  ))}
                </ul>
              ))}
          </div>

          {data.viewers.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ninguém ainda. Busque uma pessoa acima.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {data.viewers.map((viewer) => (
                <Person
                  key={viewer.actorId}
                  name={viewer.name}
                  email={viewer.email}
                  trailing={
                    <Button variant="ghost" size="sm" disabled={pending} onClick={() => remove(viewer.actorId, viewer.name ?? viewer.email)} aria-label={`Tirar o acesso de ${viewer.name ?? viewer.email}`}>
                      <Trash2 className="size-4" aria-hidden />
                      Tirar
                    </Button>
                  }
                />
              ))}
            </ul>
          )}

          <details className="group rounded-md border">
            <summary className="cursor-pointer list-none px-3 py-2 text-sm font-medium text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
              Colar vários e-mails de uma vez
            </summary>
            <div className="space-y-2 border-t p-3">
              <label htmlFor="viewers-emails" className="sr-only">E-mails</label>
              <Textarea id="viewers-emails" value={pasted} onChange={(event) => setPasted(event.target.value)} rows={3} placeholder="um e-mail por linha, ou separados por vírgula" />
              <Button variant="outline" onClick={addPasted} disabled={pending || pasted.trim() === ""}>
                Dar acesso
              </Button>
            </div>
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Conta que lê os números</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {reader ? (
            <p className="text-foreground">
              <strong className="font-medium">{reader.name ?? reader.email}</strong>
              {reader.name && <span className="text-muted-foreground"> ({reader.email})</span>}
              {reader.configured ? "" : " · a da integração (padrão)"}. Enxerga {reader.readableSectors} de {reader.totalSectors} setores ativos.
            </p>
          ) : (
            <p className="text-muted-foreground">Conta de leitura indisponível agora.</p>
          )}
          <details className="group">
            <summary className="w-fit cursor-pointer list-none text-sm font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">Trocar a conta</summary>
            <div className="mt-2 space-y-2">
              <label htmlFor="reader-email" className="text-sm font-medium text-foreground">E-mail da conta no Zammad</label>
              <div className="flex flex-wrap gap-2">
                <Input id="reader-email" type="email" value={readerEmail} onChange={(event) => setReaderEmail(event.target.value)} placeholder="relatorio@fem.edu.br" className="max-w-sm" />
                <Button variant="outline" onClick={saveReader} disabled={pending || readerEmail.trim() === data.readerEmail}>
                  Salvar
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Uma conta só de leitura nos setores. Vazio = a dona do token de integração. O plugin só lê por ela; nunca escreve.</p>
            </div>
          </details>
        </CardContent>
      </Card>
    </div>
  );
}
