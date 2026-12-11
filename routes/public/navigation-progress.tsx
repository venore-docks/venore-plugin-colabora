"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Loader2 } from "lucide-react";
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

// Aviso escrito ("Carregando…" com giro) no alto da tela: só aparece se a espera passar de SLOW_MS, para não piscar em
// navegação rápida. É o sinal que a pessoa LÊ; a barra fina e o esmaecimento sozinhos passavam despercebidos.
const SLOW_MS = 400;

function SlowNavigationNotice() {
  // Monta só enquanto navega: o estado nasce falso a cada navegação, sem precisar zerar em efeito.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(timer);
  }, []);
  if (!slow) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[70] flex justify-center px-4" aria-hidden>
      <div className="flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm font-medium text-card-foreground shadow-lg">
        <Loader2 className="size-4 animate-spin text-primary" />
        Carregando… aguarde, não precisa clicar de novo
      </div>
    </div>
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
      {navigating && <SlowNavigationNotice />}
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
