import { cn } from "@venore/plugin-sdk/ui";

// Peças do painel da Visão da direção, sem estado: servem aos componentes de servidor e aos de cliente.

// Um bloco do painel: título, uma linha que diz de quando é o dado, e o conteúdo. Um nível de caixa só.
// `flush`: o conteúdo vai de borda a borda (tabela); o título e a legenda mantêm o recuo do card.
export function Panel({ title, hint, aside, flush, className, children }: { title: string; hint?: React.ReactNode; aside?: React.ReactNode; flush?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("min-w-0 rounded-lg border bg-card", flush ? "py-4" : "p-4", className)}>
      <div className={cn("mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1", flush && "px-4")}>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Legend({ items }: { items: { label: string; className: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-sm", item.className)} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
