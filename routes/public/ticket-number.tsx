import { cn } from "@venore/plugin-sdk/ui";

// Número do chamado (#37117), o mesmo texto em toda lista (v1.37.0). Discreto de propósito: sem caixa e sem cor de
// estado, só um cinza de apoio que escurece quando a linha recebe o mouse (`group` no link da linha). `trailing`
// põe o ponto separador depois, para abrir a linha de detalhes: "#37117 · Setor · Nome · há 3 h".
export function TicketNumber({ number, trailing = true, className }: { number: string; trailing?: boolean; className?: string }) {
  return (
    <>
      <span className={cn("font-medium text-muted-foreground/80 tabular-nums transition-colors group-hover:text-foreground", className)}>
        <span className="sr-only">Chamado </span>
        <span aria-hidden>#</span>
        {number}
      </span>
      {trailing && (
        <span aria-hidden className="text-muted-foreground/60">
          ·
        </span>
      )}
    </>
  );
}
