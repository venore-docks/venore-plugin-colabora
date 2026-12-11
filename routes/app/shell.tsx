import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn, PushToggle, SignOutButton } from "@venore/plugin-sdk/ui";
import { isNotificationsEnabled } from "@venore/plugin-sdk/notifications";
import { isWebPushEnabled } from "@venore/plugin-sdk/web-push";
import type { NavItem, NavKey } from "../views/nav";
import { LinkPending } from "../public/link-pending";
import { MoreTabs } from "./more-tabs";

// Quantas abas cabem na barra inferior do celular. Com mais do que isso, as últimas vão para "Mais".
const MAX_TABS = 5;

// Casca do app Colabora: cabeçalho fixo + navegação inferior, no formato de app de celular. NÃO usa a casca do
// Venore Docks (a página roda sob /ext, fora do layout da plataforma). Respeita a área segura (notch e barra de
// gestos) via env(safe-area-inset-*), habilitada pelo viewport-fit=cover do layout raiz. As abas vêm de
// views/nav.ts (as mesmas pílulas do portal, por papel).
export type AppNav = { active: NavKey; items: NavItem[]; counts?: Partial<Record<NavKey, number>> };

export async function AppShell({
  title,
  subtitle,
  backHref,
  backLabel,
  homeHref,
  nav,
  children,
}: {
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  /** Início do app: liga o botão "Sair da conta" e é para onde o próximo login volta. */
  homeHref?: string;
  nav?: AppNav;
  children: React.ReactNode;
}) {
  const items = nav?.items ?? [];
  const overflow = items.length > MAX_TABS;
  const shown = overflow ? items.slice(0, MAX_TABS - 1) : items;
  const extra = overflow ? items.slice(MAX_TABS - 1) : [];
  const extraCount = extra.reduce((sum, item) => sum + (nav?.counts?.[item.key] ?? 0), 0);
  // Sino só aparece com o push configurado e o admin ligado (/admin/settings/notifications).
  const pushOn = isWebPushEnabled() && (await isNotificationsEnabled());
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-2xl items-center gap-1 px-2">
          {backHref && (
            <Link
              href={backHref}
              aria-label={backLabel ?? "Voltar"}
              title={backLabel}
              className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <ArrowLeft className="size-5" />
            </Link>
          )}
          <div className={cn("min-w-0 flex-1", !backHref && "ps-2")}>
            <h1 className="truncate text-base leading-tight font-semibold">{title}</h1>
            {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          {/* Avisos push (v1.20.0): no app instalado não há menu principal, então o sino fica no cabeçalho. É aqui
              que o iPhone consegue ativar (push no iOS só funciona com o app na tela de início). */}
          {pushOn && <PushToggle variant="icon" />}
          {/* Sair da conta (v1.35.0): sem o menu do usuário do tema, o app não tinha logoff. Só nas telas de topo
              (sem "voltar"), para não disputar o cabeçalho das telas de detalhe; o próximo login volta pro app. */}
          {!backHref && homeHref && <SignOutButton variant="icon" callbackUrl={homeHref} />}
        </div>
      </header>

      <main className={cn("mx-auto w-full max-w-2xl flex-1 px-4 py-4", nav && "pb-28")}>
        {/* Convite para ativar os avisos neste aparelho; some ao ativar ou dispensar. */}
        {pushOn && (
          <div className="mb-4">
            <PushToggle variant="prompt" />
          </div>
        )}
        {children}
      </main>

      {nav && items.length > 0 && (
        <nav aria-label="Navegação do app" className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
          <ul className="mx-auto grid max-w-2xl" style={{ gridTemplateColumns: `repeat(${shown.length + (overflow ? 1 : 0)}, minmax(0, 1fr))` }}>
            {shown.map((item) => {
              const active = nav.active === item.key;
              const count = nav.counts?.[item.key] ?? 0;
              return (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex min-h-14 flex-col items-center justify-center gap-0.5 border-t-2 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      active ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span className="relative">
                      <item.icon className="size-5" />
                      {count > 0 && (
                        <span className="absolute -end-3 -top-2 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground">
                          {count > 99 ? "99+" : count}
                        </span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      {item.shortLabel}
                      <LinkPending />
                    </span>
                  </Link>
                </li>
              );
            })}
            {overflow && (
              <MoreTabs active={extra.some((item) => item.key === nav.active)} count={extraCount}>
                {extra.map((item) => {
                  const active = nav.active === item.key;
                  const count = nav.counts?.[item.key] ?? 0;
                  return (
                    <li key={item.key}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={cn("flex min-h-12 items-center gap-3 px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", active ? "font-medium text-primary" : "text-foreground hover:bg-muted")}
                      >
                        <item.icon className="size-5" aria-hidden />
                        <span className="flex-1">{item.label}</span>
                        {count > 0 && <span className="rounded-full bg-muted px-1.5 py-px text-xs tabular-nums text-muted-foreground">{count}</span>}
                        <LinkPending />
                      </Link>
                    </li>
                  );
                })}
              </MoreTabs>
            )}
          </ul>
        </nav>
      )}
    </div>
  );
}
