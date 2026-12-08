"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, cn } from "@venore/plugin-sdk/ui";
import { setRoleViewAction } from "../public/actions";

type Role = "manager" | "agent" | null;

const OPTIONS: { value: Role; label: string; hint: string }[] = [
  { value: null, label: "Administrador", hint: "Visão completa: todos os setores" },
  { value: "manager", label: "Gestor do setor", hint: "Só o que o seu papel de gestor libera" },
  { value: "agent", label: "Agente", hint: "Só o que o seu papel de agente libera" },
];

// Quem administra o portal e também atende escolhe com qual papel quer ver o Colabora (sem trocar de pessoa).
export function RoleViewSwitch({ role }: { role: Role }) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();

  function choose(next: Role) {
    if (next === role) return;
    startTransition(async () => {
      const result = await setRoleViewAction(next);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(next ? `Vendo só com o seu papel de ${next === "manager" ? "gestor" : "agente"}.` : "Voltou à visão de administrador.");
      startTransition(() => router.refresh());
    });
  }

  return (
    <div role="group" aria-label="Ver o Colabora com o papel" className="flex flex-wrap items-center justify-end gap-2 text-sm">
      <span className="text-muted-foreground">Ver com o papel:</span>
      {OPTIONS.map((option) => (
        <Button
          key={option.label}
          size="sm"
          variant={option.value === role ? "default" : "outline"}
          className={cn(option.value !== role && "bg-background")}
          disabled={busy}
          title={option.hint}
          aria-pressed={option.value === role}
          onClick={() => choose(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}
