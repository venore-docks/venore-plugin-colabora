"use client";

import { useEffect, useSyncExternalStore } from "react";
import { cn } from "@venore/plugin-sdk/ui";
import { isNavigating, navigatingSince, subscribeNavigation } from "../../shared/navigation-store";

// Navegação em andamento no Colabora (v1.18.2). As telas vêm do servidor e dependem do Zammad (1–3 s); sem sinal claro
// a pessoa clicava de novo. Cada <LinkPending> com a navegação pendente conta em shared/navigation-store.ts; enquanto houver
// alguma, a moldura mostra três sinais e trava novos cliques:
//   - a barra fina no topo da página (NavigationProgress);
//   - o conteúdo esmaecido, sem aceitar clique (NavigationDim);
//   - a barra correndo na base do link clicado (o próprio LinkPending).
// A trava solta sozinha depois de LOCK_MAX_MS, para nunca prender a tela se algo der errado.

const LOCK_MAX_MS = 10_000;

export function useNavigating(): boolean {
  return useSyncExternalStore(subscribeNavigation, isNavigating, () => false);
}

// Animações (React 19 junta o <style> com o mesmo href num só). Cores só por token do tema.
export const NAVIGATION_STYLE = `
@keyframes colabora-nav-grow { 0% { width: 0 } 30% { width: 45% } 100% { width: 85% } }
@keyframes colabora-nav-sweep { 0% { transform: translateX(-100%) } 100% { transform: translateX(250%) } }
.colabora-nav-top { animation: colabora-nav-grow 2.4s cubic-bezier(.1,.7,.3,1) forwards }
.colabora-nav-sweep::before { content: ""; position: absolute; inset: 0; width: 40%; border-radius: inherit; background: var(--color-primary); animation: colabora-nav-sweep 1s ease-in-out infinite }
@media (prefers-reduced-motion: reduce) {
  .colabora-nav-top { animation-duration: 6s }
  .colabora-nav-sweep::before { animation-duration: 2.5s }
}
`;

export function NavigationStyle() {
  return (
    <style href="colabora-navigation" precedence="default">
      {NAVIGATION_STYLE}
    </style>
  );
}

// Barra no topo da página + trava de cliques e teclas (Enter/Espaço) dentro da moldura do Colabora.
export function NavigationProgress() {
  const navigating = useNavigating();

  useEffect(() => {
    if (!navigating) return;
    const block = (event: Event) => {
      if (Date.now() - navigatingSince() > LOCK_MAX_MS) return;
      const target = event.target as Element | null;
      if (!target?.closest?.("[data-colabora-root]")) return;
      if (event instanceof KeyboardEvent && event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener("click", block, true);
    document.addEventListener("keydown", block, true);
    return () => {
      document.removeEventListener("click", block, true);
      document.removeEventListener("keydown", block, true);
    };
  }, [navigating]);

  return (
    <>
      <NavigationStyle />
      {navigating && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px]" aria-hidden>
          <div className="colabora-nav-top h-full bg-primary shadow-[0_0_8px_var(--color-primary)]" />
        </div>
      )}
      <span role="status" aria-live="polite" className="sr-only">
        {navigating ? "Carregando…" : ""}
      </span>
    </>
  );
}

// O conteúdo da tela: esmaece e não aceita clique enquanto a próxima tela não chega.
export function NavigationDim({ children, className }: { children: React.ReactNode; className?: string }) {
  const navigating = useNavigating();
  return (
    <div aria-busy={navigating || undefined} className={cn("transition-opacity duration-200", navigating && "pointer-events-none cursor-progress opacity-50", className)}>
      {children}
    </div>
  );
}
