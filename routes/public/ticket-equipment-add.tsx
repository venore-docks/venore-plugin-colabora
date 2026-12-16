"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button, Input } from "@venore/plugin-sdk/ui";
import { addTicketEquipmentAction } from "./actions";

// Equipe: inclui um equipamento (plugin Patrimônio) num chamado que já existe. Fica recolhido até a pessoa pedir; o
// botão da câmera é do Patrimônio e avisa por um evento na janela. O servidor confere tudo de novo.
export function TicketEquipmentAdd({ ticketId, scanner, eventName }: { ticketId: number; scanner: React.ReactNode; eventName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const add = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text) {
        setError("Leia a etiqueta ou digite o código do equipamento.");
        return;
      }
      setError(null);
      setAdded(null);
      startTransition(async () => {
        const result = await addTicketEquipmentAction(ticketId, text);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setCode("");
        setAdded(`${result.data.assetNumber} · ${result.data.name} incluído no chamado.`);
        router.refresh();
      });
    },
    [router, ticketId],
  );

  useEffect(() => {
    if (!open) return;
    function onRead(event: Event) {
      const detail = (event as CustomEvent<unknown>).detail;
      if (typeof detail === "string") add(detail);
    }
    window.addEventListener(eventName, onRead);
    return () => window.removeEventListener(eventName, onRead);
  }, [add, eventName, open]);

  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" className="h-10" onClick={() => setOpen(true)}>
        <Plus className="size-4" />
        Incluir equipamento
      </Button>
    );
  }

  return (
    <div className="space-y-3">
      {scanner}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          add(code);
        }}
      >
        <label className="min-w-40 flex-1 space-y-1.5 text-sm">
          <span className="block text-muted-foreground">Código da etiqueta ou número de patrimônio</span>
          <Input
            value={code}
            onChange={(event) => {
              setCode(event.target.value);
              setError(null);
            }}
            placeholder="Ex.: EVC-DP3"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
            className="font-mono uppercase"
          />
        </label>
        <Button type="submit" variant="outline" disabled={pending}>
          Incluir
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {added && !error && (
        <p role="status" className="text-sm text-muted-foreground">
          {added}
        </p>
      )}
    </div>
  );
}
