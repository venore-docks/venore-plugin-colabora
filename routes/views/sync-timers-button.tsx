"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@venore/plugin-sdk/ui";
import { syncSectorTimersAction } from "../public/actions";

// "Atualizar registros": registra o histórico dos chamados abertos do setor que ainda não têm tempo gravado. Por
// clique entram até 40 chamados; se sobrar, o aviso diz para clicar de novo.
export function SyncTimersButton({ groupId, pending }: { groupId?: number; pending: number }) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const result = await syncSectorTimersAction({ groupId });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const { synced, failed, remaining } = result.data;
      if (failed > 0) toast.error(`${failed} ${failed === 1 ? "chamado não pôde" : "chamados não puderam"} ser lido${failed === 1 ? "" : "s"} no Zammad. Tente de novo.`);
      else if (remaining > 0) toast.success(`${synced} registrados. Faltam ${remaining}: clique de novo.`);
      else toast.success(synced > 0 ? `${synced} ${synced === 1 ? "chamado registrado" : "chamados registrados"}.` : "Tudo já estava registrado.");
      startTransition(() => router.refresh());
    });
  }

  return (
    <Button type="button" variant={pending > 0 ? "default" : "outline"} className="h-10" disabled={busy} onClick={run}>
      <RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} aria-hidden />
      {busy ? "Registrando…" : pending > 0 ? `Registrar ${pending} ${pending === 1 ? "chamado" : "chamados"}` : "Atualizar registros"}
    </Button>
  );
}
