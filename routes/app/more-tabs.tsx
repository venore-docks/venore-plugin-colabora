"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@venore/plugin-sdk/ui";

// Aba "Mais" da barra inferior do app: guarda as abas que não cabem (gestor/administrador têm muitas). Os links vêm
// prontos do servidor (`children`); aqui só abre e fecha o painel. `active`: a tela atual é uma das guardadas.
export function MoreTabs({ active, count, children }: { active: boolean; count: number; children: React.ReactNode }) {
  // O painel guarda a tela em que foi aberto: trocar de tela o fecha sozinho.
  const pathname = usePathname();
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const setOpen = (value: boolean) => setOpenAt(value ? pathname : null);
  const root = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <li ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="true"
        className={cn(
          "relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 border-t-2 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          active ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
        )}
      >
        <span className="relative">
          <MoreHorizontal className="size-5" aria-hidden />
          {count > 0 && <span className="absolute -end-3 -top-2 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground">{count > 99 ? "99+" : count}</span>}
        </span>
        Mais
      </button>
      {open && <ul className="absolute end-1 bottom-full mb-2 w-52 divide-y overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-md">{children}</ul>}
    </li>
  );
}
