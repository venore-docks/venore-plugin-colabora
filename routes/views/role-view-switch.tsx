"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Eye, Loader2 } from "lucide-react";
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
// Em qualquer papel: um botão discreto, sem caixa de aviso, que abre a lista de papéis.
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

  // Um só gatilho, discreto, nos dois estados: escolher o papel é preferência de uso, não um alerta. O papel atual
  // aparece em texto de apoio; a troca (inclusive voltar a administrador) fica no menu.
  const current = labelOf(role);
  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 gap-1.5 px-2 text-xs font-normal text-muted-foreground hover:text-foreground"
            disabled={busy}
            aria-label={`Ver o Colabora com o papel. Agora: ${current}`}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Eye className="size-3.5" aria-hidden />}
            <span>
              Vendo como <span className="font-medium text-foreground">{current}</span>
            </span>
            <ChevronDown className="size-3.5" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        {menu}
      </DropdownMenu>
    </div>
  );
}
