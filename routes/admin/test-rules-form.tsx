"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Switch, Textarea } from "@venore/plugin-sdk/ui";
import { splitList, type TestRules } from "../../shared/test-tickets";
import { saveTestRulesAction } from "./actions";

type GroupOption = { id: number; name: string; active: boolean };

// Avisa ao fechar a aba com alterações não salvas.
function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
}

function Field({ label, help, children }: { label: string; help: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5 text-sm">
      <span className="font-medium text-foreground">{label}</span>
      <span className="block text-xs text-muted-foreground">{help}</span>
      {children}
    </label>
  );
}

export function TestRulesForm({ rules, groups }: { rules: TestRules; groups: GroupOption[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Ids marcados. Um id que não está na lista do Zammad (setor apagado ou leitura falhou) é mantido como está.
  const [groupIds, setGroupIds] = useState<number[]>(rules.groupIds);
  const [tags, setTags] = useState(rules.tags.join(", "));
  const [titlePrefix, setTitlePrefix] = useState(rules.titlePrefix);
  const [testNumbers, setTestNumbers] = useState(rules.testNumbers.join("\n"));
  const [realNumbers, setRealNumbers] = useState(rules.realNumbers.join("\n"));
  const [includeInStats, setIncludeInStats] = useState(rules.includeInStats);

  const next = useMemo(
    () => ({
      groupIds: [...groupIds].sort((a, b) => a - b),
      tags: splitList(tags).map((tag) => tag.toLowerCase()),
      titlePrefix,
      testNumbers: splitList(testNumbers).map((value) => value.replace(/^#/, "")),
      realNumbers: splitList(realNumbers).map((value) => value.replace(/^#/, "")),
      includeInStats,
    }),
    [groupIds, tags, titlePrefix, testNumbers, realNumbers, includeInStats],
  );
  const saved = useMemo(() => ({ ...rules, groupIds: [...rules.groupIds].sort((a, b) => a - b) }), [rules]);
  const dirty = JSON.stringify(next) !== JSON.stringify(saved);
  useUnsavedWarning(dirty);

  const known = new Set(groups.map((group) => group.id));
  const unknownSelected = groupIds.filter((id) => !known.has(id));

  function toggleGroup(id: number, checked: boolean) {
    setGroupIds((current) => (checked ? [...new Set([...current, id])] : current.filter((value) => value !== id)));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await saveTestRulesAction(next);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Regras de chamados de teste salvas.");
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">O que é chamado de teste</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <fieldset className="space-y-2 text-sm">
            <legend className="font-medium text-foreground">Setores de teste</legend>
            <p className="text-xs text-muted-foreground">
              Todo chamado nestes setores é de teste. Chamados de setores a que a pessoa não tem acesso já ficam fora das contas dela, marcados ou não.
            </p>
            {groups.length === 0 ? (
              <p className="text-xs text-muted-foreground">Lista de setores indisponível.</p>
            ) : (
              <ul className="grid max-h-72 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2">
                {groups.map((group) => (
                  <li key={group.id}>
                    <label className="flex min-h-11 items-center gap-2 rounded px-2 hover:bg-muted">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={groupIds.includes(group.id)}
                        onChange={(event) => toggleGroup(group.id, event.target.checked)}
                      />
                      <span className="min-w-0 truncate">{group.name}</span>
                      {!group.active && <span className="text-xs text-muted-foreground">(inativo)</span>}
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {unknownSelected.length > 0 && <p className="text-xs text-muted-foreground">Também marcados (fora da lista): setor #{unknownSelected.join(", #")}.</p>}
          </fieldset>

          <Field label="Tags de teste" help="Chamado com qualquer uma destas tags no Zammad é de teste. Separe por vírgula. Em branco, a tag não conta.">
            <Input value={tags} maxLength={400} placeholder="teste" onChange={(event) => setTags(event.target.value)} className="sm:max-w-sm" />
          </Field>

          <label className="flex items-start gap-3 text-sm">
            <Switch checked={titlePrefix} onCheckedChange={setTitlePrefix} className="mt-0.5" />
            <span className="space-y-1">
              <span className="block font-medium text-foreground">Título começando com “TESTE”</span>
              <span className="block text-xs text-muted-foreground">
                “TESTE …”, “[Teste] …” e “(teste) …” contam como teste, como no gatilho do Zammad. Um chamado real com título assim (ex.: “Teste de
                impressora”) entra em “Tratar como real”.
              </span>
            </span>
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Exceções por chamado</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Tratar como teste" help="Números dos chamados, um por linha (ex.: 37171).">
            <Textarea rows={4} value={testNumbers} onChange={(event) => setTestNumbers(event.target.value)} />
          </Field>
          <Field label="Tratar como real" help="Vence todas as regras acima. Números, um por linha (ex.: 37170).">
            <Textarea rows={4} value={realNumbers} onChange={(event) => setRealNumbers(event.target.value)} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          <label className="flex items-start gap-3 text-sm">
            <Switch checked={includeInStats} onCheckedChange={setIncludeInStats} className="mt-0.5" />
            <span className="space-y-1">
              <span className="block font-medium text-foreground">Incluir chamados de teste nas contas</span>
              <span className="block text-xs text-muted-foreground">
                Só para conferir os painéis com dados de teste. Ligado, os números do Início do gestor e dos Tempos do setor passam a contar os testes.
              </span>
            </span>
          </label>
        </CardContent>
      </Card>

      <Button type="submit" disabled={pending || !dirty}>
        {pending ? "Salvando…" : "Salvar regras"}
      </Button>
    </form>
  );
}
