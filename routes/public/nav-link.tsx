"use client";

import { useCallback, useEffect, useTransition, type ComponentProps } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { beginNavigation } from "../../shared/navigation-store";
import { LinkPending } from "./link-pending";

// Substituto do `next/link` em TODO o plugin: o traço de "carregando" (LinkPending) já vem junto, e com ele a barra no topo,
// o conteúdo esmaecido e a trava de novos cliques da moldura (navigation-progress.tsx). Assim nenhum link novo fica mudo
// enquanto o servidor responde, e a pessoa não precisa clicar de novo. Importe `Link from "…/public/nav-link"`.
// Quem já tem um <LinkPending /> dentro do link (com classe própria) pode usar `Link` do next normalmente.
export default function NavLink({ children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link {...props}>
      {children}
      <LinkPending />
    </Link>
  );
}

// Navegação por código (clique em gráfico, resultado de busca…): mesma sinalização do link. O `router.push` dentro de uma
// transição mantém `pending` até a tela nova chegar; enquanto isso a moldura mostra o carregamento e trava cliques.
export function useGo(): (href: string) => void {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useEffect(() => (pending ? beginNavigation() : undefined), [pending]);
  return useCallback((href: string) => startTransition(() => router.push(href)), [router]);
}
