"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@venore/plugin-sdk/ui";
import { APP_SURFACE, PORTAL_SURFACE, type SurfaceKey } from "../../shared/routes";
import type { RequesterOption } from "../../shared/requester-choice";
import { changeRequesterAction } from "../public/actions";
import { PeopleSearch } from "../public/requester-picker";

// "Alterar solicitante" (equipe do setor do chamado). Recolhido por padrão; escolhida a pessoa, pede a confirmação com o
// que muda antes de enviar. O servidor confere de novo o setor, o estado do chamado e a conta escolhida.
export function RequesterChange({ ticketId, currentName, surfaceKey }: { ticketId: number; currentName: string; surfaceKey: SurfaceKey }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<RequesterOption | null>(null);
  const [pending, startTransition] = useTransition();
  const paths = surfaceKey === "app" ? APP_SURFACE : PORTAL_SURFACE;

  function close() {
    setOpen(false);
    setChosen(null);
  }

  function confirm() {
    if (!chosen) return;
    startTransition(async () => {
      const result = await changeRequesterAction(ticketId, chosen.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      close();
      if (result.data.canFollow) {
        toast.success(`${result.data.name} agora é quem solicita este chamado.`);
        router.refresh();
      } else {
        // Quem trocou não enxerga mais o chamado (era só solicitante): a tela dele daria "não encontrado".
        toast.success(`${result.data.name} agora é quem solicita este chamado. Ele sai da sua lista.`);
        router.push(paths.home);
      }
    });
  }

  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)} className="-ms-2 text-muted-foreground">
        <Pencil className="size-4" />
        Alterar solicitante
      </Button>
    );
  }

  return (
    <div className="space-y-3 rounded-md border p-3">
      {chosen ? (
        <>
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">
              Passar o chamado de {currentName} para {chosen.name}?
            </p>
            <p className="text-xs text-muted-foreground">
              {chosen.name} passa a acompanhar o chamado, receber os avisos e decidir quando ele for concluído. Quem era o solicitante deixa de vê-lo.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={confirm} disabled={pending}>
              {pending ? "Alterando…" : "Alterar solicitante"}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setChosen(null)} disabled={pending}>
              Escolher outra pessoa
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor={`requester-change-${ticketId}`} className="text-sm font-medium text-foreground">
              Quem passa a ser o solicitante?
            </label>
            <Button type="button" variant="ghost" size="sm" onClick={close}>
              Cancelar
            </Button>
          </div>
          <PeopleSearch inputId={`requester-change-${ticketId}`} hintId={`requester-change-hint-${ticketId}`} onPick={setChosen} />
          <p id={`requester-change-hint-${ticketId}`} className="text-xs text-muted-foreground">
            Busque por nome ou e-mail. Hoje o solicitante é {currentName}.
          </p>
        </>
      )}
    </div>
  );
}
