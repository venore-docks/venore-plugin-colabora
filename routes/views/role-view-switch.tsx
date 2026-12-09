"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Eye, Loader2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@venore/plugin-sdk/ui";
import { setRoleViewAction } from "../public/actions";

type Role = "manager" | "agent" | null;

const OPTIONS: { value: Role; key: string; label: string; hint: string }[] = [
  { value: null, key: "admin", label: "Administrador", hint: "Visão completa, com todos os setores." },
  { value: "manager", key: "manager", label: "Gestor do setor", hint: "Só o que o seu papel de gestor libera." },
  { value: "agent", key: "agent", label: "Agente", hint: "Só o que o seu papel de agente libera." },
];

const keyOf = (role: Role) => role ?? "admin";
const labelOf = (role: Role) => OPTIONS.find((option) => option.value === role)?.label ?? "Administrador";

// Quem administra o portal e também atende escolhe com qual papel quer ver o Colabora (sem trocar de pessoa).
// Visão de administrador: um botão discreto que abre a lista de papéis. Visão restrita: faixa de aviso (a tela
// mostra menos do que o normal) com UMA ação principal, voltar a administrador, e a troca recolhida no menu.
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

  const menu = (
    <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-2rem)]">
      <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Ver o Colabora com o papel de</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={keyOf(role)}
        onValueChange={(key) => choose(OPTIONS.find((option) => option.key === key)?.value ?? null)}
      >
        {OPTIONS.map((option) => (
          <DropdownMenuRadioItem key={option.key} value={option.key} className="items-start py-2">
            <span className="min-w-0">
              <span className="block font-medium text-foreground">{option.label}</span>
              <span className="block text-xs text-muted-foreground">{option.hint}</span>
            </span>
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  );

  if (role === null) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" className="bg-background" disabled={busy} aria-label="Ver o Colabora com o papel. Agora: Administrador">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />}
            Ver com o papel
            <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        {menu}
      </DropdownMenu>
    );
  }

  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-lg border border-warning-border bg-warning-soft px-4 py-3 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="flex min-w-0 items-start gap-2">
        <Eye className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span className="min-w-0">
          Vendo como <strong className="font-semibold">{labelOf(role)}</strong>
          <span className="block text-muted-foreground">Você é administrador, mas a tela mostra só o que este papel libera.</span>
        </span>
      </p>
      <div className="flex gap-2">
        <Button size="sm" className="flex-1 sm:flex-none" disabled={busy} onClick={() => choose(null)}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Undo2 className="size-4" />}
          Voltar a administrador
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="outline" className="bg-background" disabled={busy} aria-label="Trocar o papel">
              Trocar
              <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          {menu}
        </DropdownMenu>
      </div>
    </div>
  );
}
