import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { Button, cn, PushToggle } from "@venore/plugin-sdk/ui";
import { isNotificationsEnabled } from "@venore/plugin-sdk/notifications";
import { isWebPushEnabled } from "@venore/plugin-sdk/web-push";
import type { AppViewer } from "../../index";
import { surfaceFor, type SurfaceKey } from "../../shared/routes";
import { AppShell } from "../app/shell";
import { navItemsFor, type NavKey } from "./nav";
import { ViewAsBar } from "./view-as-bar";
import { LinkPending } from "../public/link-pending";
import { NavigationDim, NavigationProgress } from "../public/navigation-progress";
import { SCROLL_TAB_CLASS, ScrollTabs } from "./scroll-tabs";
import { TicketSearch } from "./ticket-search";

// Moldura de toda tela do Colabora. Mesma API nas duas superfícies; só o desenho muda:
//   app    → AppShell (cabeçalho fixo + abas embaixo), SEM a casca do Venore Docks;
//   portal → conteúdo dentro da casca do site, com título e a navegação do Colabora em pílulas.
export type FrameProps = {
  surfaceKey: SurfaceKey;
  /** Quem está vendo (define a navegação). Sem ele (erro de carga), a moldura sai sem navegação. */
  viewer: AppViewer | null;
  /** Item de navegação ativo; null em telas de detalhe. */
  active: NavKey | null;
  title: string;
  subtitle?: string;
  /** Link "voltar" (no app vira a seta do cabeçalho). */
  backHref?: string;
  /** Texto do link "voltar" quando ele não leva à lista (ex.: "Voltar ao chamado pai #123"). */
  backLabel?: string;
  /** Números nas abas/pílulas (ex.: fila, atribuídos). */
  counts?: Partial<Record<NavKey, number>>;
  /** Ações no canto do título (só no portal). */
  actions?: React.ReactNode;
  children: React.ReactNode;
};

export async function ColaboraFrame({ surfaceKey, viewer, active, title, subtitle, backHref, backLabel, counts, actions, children }: FrameProps) {
  const surface = surfaceFor(surfaceKey);
  if (surfaceKey === "app") {
    return (
      <div data-colabora-root className="contents">
        <NavigationProgress />
        <AppShell
        title={title}
        subtitle={subtitle}
        backHref={backHref}
        backLabel={backLabel}
        homeHref={surface.home}
        // Telas de detalhe (active=null) ficam sem a barra de abas: a resposta ocupa o rodapé.
        nav={viewer && active ? { active, items: navItemsFor(surface, viewer), counts } : undefined}
      >
        <NavigationDim className="space-y-4">
          <ViewAsBar showPicker={active === "home"} homeHref={surface.home} />
          {children}
        </NavigationDim>
      </AppShell>
      </div>
    );
  }

  // Portal (regra de design do core, `.claude/rules/ui-design.md`): uma barra do Colabora (v1.37.0) com o nome, a
  // navegação em pílulas (a ativa em cor de marca, a única cor da barra) e a busca de chamados; abaixo, o título sem
  // rótulo em maiúsculas, contador discreto. "Abrir chamado" não é aba: vira botão de contorno no canto do título, em TODAS as
  // telas (inclusive o chamado), menos a própria tela de abertura e o Início do colaborador — lá a lista de setores
  // já é o "abrir chamado". O Início da equipe (gestor/agente) não tem esse atalho, então o botão aparece.
  const pushOn = isWebPushEnabled() && (await isNotificationsEnabled());
  const items = viewer ? navItemsFor(surface, viewer).filter((item) => item.key !== "new") : [];
  const newTicketAction =
    viewer && !viewer.reportOnly && actions === undefined && active !== "new" && !(active === "home" && !viewer.isStaff) ? (
      <Button asChild variant="outline" size="sm">
        <Link href={surface.newTicket}>
          <Plus className="size-4" />
          Novo chamado
        </Link>
      </Button>
    ) : null;
  return (
    <div data-colabora-root className="w-full max-w-5xl space-y-6 pt-2 pb-8">
      <NavigationProgress />
      <header className="space-y-6">
        {viewer && (
          <div className="flex items-center gap-2 rounded-xl border bg-card p-1.5 ps-3 sm:gap-3 sm:ps-4">
            <span className="hidden shrink-0 text-sm font-semibold text-foreground sm:inline">Colabora</span>
            <div className="min-w-0 flex-1">
              {items.length > 0 && (
                <ScrollTabs label="Navegação do Colabora" fade="card" className="gap-1 border-b-0">
                  {items.map((item) => {
                    const isActive = item.key === active;
                    const count = counts?.[item.key] ?? 0;
                    return (
                      <Link
                        key={item.key}
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                        className={cn(
                          SCROLL_TAB_CLASS,
                          // `relative` fixo: o traço do LinkPending não precisa mexer na posição do link durante o carregamento.
                          "relative rounded-md px-3 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          isActive ? "bg-primary font-medium text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        <span className="whitespace-nowrap">{item.label}</span>
                        {count > 0 && (
                          <span
                            className={cn("shrink-0 rounded-full px-1.5 py-px text-xs tabular-nums", isActive ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-muted-foreground")}
                            title={item.key === "queue" ? `${count} aguardando a sua decisão` : undefined}
                            aria-label={item.key === "queue" ? `${count} aguardando a sua decisão` : undefined}
                          >
                            {count}
                          </span>
                        )}
                        <LinkPending />
                      </Link>
                    );
                  })}
                </ScrollTabs>
              )}
            </div>
            {!viewer.reportOnly && <TicketSearch surfaceKey={surfaceKey} isStaff={viewer.isStaff} />}
          </div>
        )}
        {backHref && (
          <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4 rtl:rotate-180" />
            {backLabel ?? "Voltar"}
          </Link>
        )}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight break-words text-foreground">{title}</h1>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          {actions ?? newTicketAction}
        </div>
      </header>
      <NavigationDim className="space-y-6">
        <ViewAsBar showPicker={active === "home"} homeHref={surface.home} />
        {children}
      </NavigationDim>
    </div>
  );
}
