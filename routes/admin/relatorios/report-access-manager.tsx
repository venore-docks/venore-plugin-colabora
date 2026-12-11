"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { TriangleAlert, Trash2 } from "lucide-react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Textarea } from "@venore/plugin-sdk/ui";
import type { ReportAccessData } from "../../../features/manage-report-access/types";
import { addReportViewersAction, removeReportViewerAction, saveReportReaderAction } from "../actions";

export function ReportAccessManager({ data }: { data: ReportAccessData }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [text, setText] = useState("");
  const [readerEmail, setReaderEmail] = useState(data.readerEmail);
  const { reader } = data;
  const empty = reader !== null && reader.readableSectors === 0;

  function add() {
    startTransition(async () => {
      const result = await addReportViewersAction(text);
      if (!result.ok) return void toast.error(result.error);
      const { added, alreadyHave, notFound, invalid } = result.data;
      if (added.length > 0) toast.success(added.length === 1 ? "1 pessoa recebeu a flag." : `${added.length} pessoas receberam a flag.`);
      const notes = [alreadyHave.length > 0 && `Já tinham: ${alreadyHave.join(", ")}.`, notFound.length > 0 && `Sem conta aprovada no portal: ${notFound.join(", ")}.`, invalid.length > 0 && `Fora do formato de e-mail: ${invalid.join(", ")}.`].filter(Boolean);
      if (notes.length > 0) toast.warning(notes.join(" "));
      if (added.length > 0) setText("");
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

  function remove(actorId: string) {
    startTransition(async () => {
      const result = await removeReportViewerAction(actorId);
      if (!result.ok) return void toast.error(result.error);
      toast.success("Flag removida.");
      startTransition(() => router.refresh());
    });
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Quem lê os números</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {reader ? (
            <>
              <p className="text-foreground">
                Conta de leitura{reader.configured ? "" : " (a da integração, padrão)"}: <strong className="font-medium">{reader.name ?? reader.email}</strong>
                {reader.name && <span className="text-muted-foreground"> ({reader.email})</span>}. Ela enxerga {reader.readableSectors} de {reader.totalSectors} setores ativos.
              </p>
              {empty ? (
                <p className="flex items-start gap-2 text-warning" role="alert">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>Essa conta não tem acesso a nenhum setor no Zammad, então o relatório de quem tem a flag aparece vazio. Dê a ela acesso de leitura aos setores no Zammad (o plugin não altera permissões lá).</span>
                </p>
              ) : (
                reader.readableSectors < reader.totalSectors && <p className="text-muted-foreground">Os setores que ela não enxerga não aparecem no relatório de quem tem a flag.</p>
              )}
            </>
          ) : (
            <p className="text-warning" role="alert">{data.readerError ?? "Não foi possível identificar a conta de leitura."}</p>
          )}
          <div className="space-y-2 pt-2">
            <label htmlFor="reader-email" className="text-sm font-medium text-foreground">E-mail da conta de leitura no Zammad</label>
            <div className="flex flex-wrap gap-2">
              <Input id="reader-email" type="email" value={readerEmail} onChange={(event) => setReaderEmail(event.target.value)} placeholder="relatorio@fem.edu.br" className="max-w-sm" />
              <Button onClick={saveReader} disabled={pending || readerEmail.trim() === data.readerEmail}>Salvar</Button>
            </div>
            <p className="text-xs text-muted-foreground">Uma conta só de leitura nos setores. Vazio = usa a conta dona do token de integração. O plugin só lê por ela; nunca escreve.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Quem tem a flag Relatório Geral ({data.viewers.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.viewers.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ninguém ainda. Cole e-mails abaixo para dar a flag.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {data.viewers.map((viewer) => (
                <li key={viewer.actorId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-foreground">{viewer.name ?? viewer.email}</span>
                    {viewer.name && <span className="block truncate text-xs text-muted-foreground">{viewer.email}</span>}
                  </span>
                  <Button variant="ghost" size="sm" disabled={pending} onClick={() => remove(viewer.actorId)} aria-label={`Tirar a flag de ${viewer.name ?? viewer.email}`}>
                    <Trash2 className="size-4" />
                    Tirar
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="space-y-2">
            <label htmlFor="viewers-emails" className="text-sm font-medium text-foreground">Dar a flag por e-mail</label>
            <Textarea id="viewers-emails" value={text} onChange={(event) => setText(event.target.value)} rows={3} placeholder="um e-mail por linha, ou separados por vírgula" />
            <p className="text-xs text-muted-foreground">A pessoa precisa ter conta aprovada no portal. Ela passa a ver a aba Relatório; sem conta no Zammad, vê só essa aba.</p>
            <Button onClick={add} disabled={pending || text.trim() === ""}>Dar a flag</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
