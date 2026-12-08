"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, Card, CardContent, CardHeader, CardTitle, Switch } from "@venore/plugin-sdk/ui";
import { PUSH_EVENTS, type PushAudience } from "../../shared/push-config";
import type { PushKind } from "../../shared/push-diff";
import { savePushConfigAction } from "./actions";

const GROUPS: { audience: PushAudience; title: string; hint: string }[] = [
  { audience: "solicitante", title: "Quem abriu o chamado", hint: "Acompanha o que acontece com o que pediu." },
  { audience: "responsavel", title: "Responsável pelo chamado", hint: "Quem está atendendo." },
  { audience: "gestor", title: "Gestores do setor", hint: "Só gestores com acesso ao setor do chamado." },
];

export function PushConfigForm({ disabled }: { disabled: PushKind[] }) {
  const router = useRouter();
  const [off, setOff] = useState<Set<PushKind>>(new Set(disabled));
  const [pending, startTransition] = useTransition();
  const dirty = off.size !== disabled.length || disabled.some((kind) => !off.has(kind));

  function toggle(kind: PushKind) {
    setOff((current) => {
      const next = new Set(current);
      if (!next.delete(kind)) next.add(kind);
      return next;
    });
  }

  function save() {
    startTransition(async () => {
      const result = await savePushConfigAction({ disabled: [...off] });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Avisos salvos.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {GROUPS.map((group) => (
        <Card key={group.audience}>
          <CardHeader>
            <CardTitle className="text-base">{group.title}</CardTitle>
            <p className="text-sm text-muted-foreground">{group.hint}</p>
          </CardHeader>
          <CardContent className="divide-y">
            {PUSH_EVENTS.filter((event) => event.audience === group.audience).map((event) => (
              <div key={event.kind} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{event.label}</p>
                  <p className="text-sm text-muted-foreground">{event.description}</p>
                </div>
                <Switch checked={!off.has(event.kind)} onCheckedChange={() => toggle(event.kind)} aria-label={`${group.title}: ${event.label}`} />
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
      <div className="flex justify-end">
        <Button onClick={save} disabled={!dirty || pending}>
          {pending ? "Salvando…" : "Salvar"}
        </Button>
      </div>
    </div>
  );
}
