import Link from "next/link";
import { cn } from "@venore/plugin-sdk/ui";
import type { DirectorReportData } from "../../features/get-director-report/types";
import { LinkPending } from "../public/link-pending";
import { Panel } from "./director-panel";

const LINE_COUNT_CLASS = "text-sm font-semibold tabular-nums text-foreground";

function Choice({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        "inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        active ? "border-foreground/30 bg-muted font-medium text-foreground" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {children}
      <LinkPending />
    </Link>
  );
}

function dayLabel(value: string): string {
  return `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
}

// Chamados abertos no período escolhido e onde cada um está agora. O período é só desta lista (a semana, os 30 dias ou um
// intervalo informado); o resto da tela segue o período do topo.
export function DirectorStateList({ breakdown, hrefs, action, hidden }: { breakdown: DirectorReportData["breakdown"]; hrefs: { week: string; month: string }; action: string; hidden: Record<string, string> }) {
  const lines = [
    { label: ["chamado com o gestor", "chamados com o gestor"], value: breakdown.withManager, hint: "Novo, Em análise, Autorizado, Reavaliação" },
    { label: ["chamado em atendimento", "chamados em atendimento"], value: breakdown.inService, hint: "Atribuído, Em andamento, Em pausa" },
    { label: ["chamado aguardando o solicitante", "chamados aguardando o solicitante"], value: breakdown.awaitingRequester, hint: "Aguardando solicitante, Não autorizado" },
    { label: ["chamado concluído", "chamados concluídos"], value: breakdown.concluded, hint: "O solicitante ainda aprova ou contesta" },
    { label: ["chamado finalizado", "chamados finalizados"], value: breakdown.finalized, hint: "Encerrados" },
    ...(breakdown.other > 0 ? [{ label: ["chamado em outro estado", "chamados em outros estados"], value: breakdown.other, hint: "" }] : []),
  ];
  const period = breakdown.kind === "custom" && breakdown.de && breakdown.ate ? `de ${dayLabel(breakdown.de)} a ${dayLabel(breakdown.ate)}` : breakdown.kind === "7" ? "na última semana" : "nos últimos 30 dias";
  return (
    <Panel title="Chamados abertos no período" hint={`${breakdown.total} ${breakdown.total === 1 ? "chamado aberto" : "chamados abertos"} ${period}, e onde estão agora.`}>
      <div className="mb-3 space-y-2">
        <div className="flex flex-wrap gap-2">
          <Choice href={hrefs.week} active={breakdown.kind === "7"}>
            Última semana
          </Choice>
          <Choice href={hrefs.month} active={breakdown.kind === "30"}>
            Últimos 30 dias
          </Choice>
        </div>
        <form method="get" action={action} className="flex flex-wrap items-end gap-2">
          {Object.entries(hidden).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <label className="text-xs text-muted-foreground">
            De
            <input type="date" name="de" required defaultValue={breakdown.de ?? ""} className="mt-0.5 block rounded-md border bg-card px-2 py-1 text-sm text-foreground" />
          </label>
          <label className="text-xs text-muted-foreground">
            Até
            <input type="date" name="ate" required defaultValue={breakdown.ate ?? ""} className="mt-0.5 block rounded-md border bg-card px-2 py-1 text-sm text-foreground" />
          </label>
          <button
            type="submit"
            className={cn("rounded-md border px-2.5 py-1 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", breakdown.kind === "custom" ? "border-foreground/30 bg-muted font-medium text-foreground" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground")}
          >
            Ver período
          </button>
        </form>
        {breakdown.invalid && (
          <p className="text-xs text-muted-foreground" role="note">
            O período informado não vale (datas fora de ordem, maior que um ano ou que não existem). Mostrando os últimos 30 dias.
          </p>
        )}
      </div>
      <ul className="space-y-3">
        {lines.map((line) => (
          <li key={line.label[0]} className="space-y-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 text-foreground">
                <span className={LINE_COUNT_CLASS}>{line.value}</span> {line.value === 1 ? line.label[0] : line.label[1]}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">{breakdown.total > 0 ? Math.round((line.value / breakdown.total) * 100) : 0}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div className="h-full rounded-full bg-primary" style={{ width: `${breakdown.total > 0 ? (line.value / breakdown.total) * 100 : 0}%` }} />
            </div>
            {line.hint && <p className="text-xs text-muted-foreground">{line.hint}</p>}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
