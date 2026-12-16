"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { X } from "lucide-react";
import { Button, Input } from "@venore/plugin-sdk/ui";
import type { TicketEquipment } from "../../contracts/types";
import { findEquipmentAction } from "./actions";

// Bloco "Equipamento" da abertura de chamado, em setor que pede isso (config do setor) e com o plugin Patrimônio
// ativo. A pessoa lê o QR da etiqueta (o botão da câmera é do Patrimônio e avisa por um evento na janela) ou digita o
// código; o Patrimônio diz qual é o equipamento. Opcional: sem equipamento o chamado abre do mesmo jeito.

export type EquipmentSlot = {
  /** Botão "Ler etiqueta com a câmera", renderizado pelo Patrimônio. */
  scanner: React.ReactNode;
  /** Evento que o botão dispara na janela, com o texto lido em `detail`. */
  eventName: string;
  max: number;
};

export function EquipmentPicker({ slot, value, onChange }: { slot: EquipmentSlot; value: TicketEquipment[]; onChange: (next: TicketEquipment[]) => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // O evento da câmera chega fora do ciclo do React: lê a lista atual por referência.
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  const full = value.length >= slot.max;

  const add = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text) {
        setError("Leia a etiqueta ou digite o código do equipamento.");
        return;
      }
      if (valueRef.current.length >= slot.max) {
        setError(`Um chamado leva até ${slot.max} equipamentos.`);
        return;
      }
      setError(null);
      startTransition(async () => {
        const result = await findEquipmentAction(text);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        if (valueRef.current.some((item) => item.id === result.data.id)) {
          setError("Este equipamento já está no chamado.");
          return;
        }
        onChange([...valueRef.current, result.data]);
        setCode("");
      });
    },
    [onChange, slot.max],
  );

  useEffect(() => {
    function onRead(event: Event) {
      const detail = (event as CustomEvent<unknown>).detail;
      if (typeof detail === "string") add(detail);
    }
    window.addEventListener(slot.eventName, onRead);
    return () => window.removeEventListener(slot.eventName, onRead);
  }, [add, slot.eventName]);

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <p className="text-base font-semibold text-foreground">
          Equipamento <span className="text-sm font-normal text-muted-foreground">(opcional)</span>
        </p>
        <p id="ticket-equipment-help" className="text-sm text-muted-foreground">
          É sobre um equipamento com etiqueta? Leia o QR ou digite o código: a equipe já recebe o chamado sabendo qual é.
        </p>
      </div>

      {value.length > 0 && (
        <ul className="space-y-1">
          {value.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2 text-sm">
              <span className="min-w-0 space-y-0.5">
                <span className="block truncate font-medium text-foreground">
                  {item.assetNumber} · {item.name}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {item.locationName} · {item.sectorName}
                </span>
              </span>
              <button type="button" aria-label={`Tirar ${item.assetNumber} do chamado`} className="shrink-0 rounded p-2 text-muted-foreground hover:bg-muted" onClick={() => onChange(value.filter((other) => other.id !== item.id))}>
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {!full && (
        <div className="space-y-3">
          {slot.scanner}
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-40 flex-1 space-y-1.5 text-sm">
              <span className="block text-muted-foreground">Código da etiqueta ou número de patrimônio</span>
              <Input
                value={code}
                onChange={(event) => {
                  setCode(event.target.value);
                  setError(null);
                }}
                // Dentro do formulário do chamado: Enter aqui inclui o equipamento, não avança a etapa.
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    add(code);
                  }
                }}
                placeholder="Ex.: EVC-DP3"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={40}
                aria-describedby="ticket-equipment-help"
                className="font-mono uppercase"
              />
            </label>
            <Button type="button" variant="outline" disabled={pending} onClick={() => add(code)}>
              Incluir
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
