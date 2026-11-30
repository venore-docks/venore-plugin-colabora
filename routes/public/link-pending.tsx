"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { useLinkStatus } from "next/link";
import { cn } from "@venore/plugin-sdk/ui";
import { beginNavigation } from "../../shared/navigation-store";
import { NavigationStyle } from "./navigation-progress";

// Sinal de "carregando" DENTRO de um <Link> (exigência do useLinkStatus): enquanto a navegação daquele link está em
// andamento, um traço na cor do tema corre na base do link (aba, chip, número) e a moldura do Colabora mostra a barra
// no topo, esmaece o conteúdo e trava novos cliques (routes/public/navigation-progress.tsx).
// O traço é posicionado em relação ao link: se o link não tem posição própria, ganha `position: relative` só enquanto
// carrega (sem deslocamento, não mexe no layout) — assim nenhum lugar que usa o LinkPending precisa mudar.
export function LinkPending({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => (pending ? beginNavigation() : undefined), [pending]);

  useLayoutEffect(() => {
    const parent = ref.current?.parentElement;
    if (!pending || !parent || getComputedStyle(parent).position !== "static") return;
    parent.style.position = "relative";
    return () => {
      parent.style.position = "";
    };
  }, [pending]);

  if (!pending) return null;
  return (
    <>
      <NavigationStyle />
      <span ref={ref} aria-hidden className={cn("colabora-nav-sweep pointer-events-none absolute inset-x-1 bottom-0 h-0.5 overflow-hidden rounded-full", className)} />
    </>
  );
}
