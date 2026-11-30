"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Cell, Label, Pie, PieChart } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, cn, type ChartConfig } from "@venore/plugin-sdk/ui";
import { LinkPending } from "../../../../public/link-pending";

export type DeadlineSlice = { key: "vencido" | "em_breve" | "no_prazo" | "sem_prazo"; label: string; value: number; href: string };

// Cor só no que pede ação: vencido e vencendo. No prazo e sem prazo ficam neutros.
const config: ChartConfig = {
  vencido: { label: "Prazo vencido", color: "var(--destructive)" },
  em_breve: { label: "Vence em breve", color: "var(--warning)" },
  no_prazo: { label: "No prazo", color: "var(--muted-foreground)" },
  sem_prazo: { label: "Sem prazo", color: "var(--border)" },
};

export function DeadlineChart({ slices, total }: { slices: DeadlineSlice[]; total: number }) {
  const router = useRouter();
  const data = slices.filter((slice) => slice.value > 0);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <ChartContainer config={config} className="aspect-square h-36 shrink-0" aria-label="Prazos dos chamados em atendimento">
        <PieChart>
          <ChartTooltip content={<ChartTooltipContent nameKey="key" hideLabel />} />
          <Pie
            data={data.length > 0 ? data : [{ key: "sem_prazo", label: "Nenhum", value: 1, href: "" }]}
            dataKey="value"
            nameKey="key"
            innerRadius={44}
            outerRadius={64}
            strokeWidth={2}
            stroke="var(--card)"
            isAnimationActive={false}
            onClick={(entry: { payload?: DeadlineSlice }) => {
              if (entry?.payload?.href) router.push(entry.payload.href);
            }}
            className={data.length > 0 ? "cursor-pointer" : undefined}
          >
            {(data.length > 0 ? data : [{ key: "sem_prazo" as const }]).map((slice) => (
              <Cell key={slice.key} fill={`var(--color-${slice.key})`} fillOpacity={slice.key === "no_prazo" ? 0.55 : 1} />
            ))}
            <Label
              content={({ viewBox }) => {
                if (!viewBox || !("cx" in viewBox) || viewBox.cx === undefined || viewBox.cy === undefined) return null;
                return (
                  <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                    <tspan x={viewBox.cx} y={viewBox.cy} className="fill-foreground text-2xl font-semibold">
                      {total}
                    </tspan>
                    <tspan x={viewBox.cx} y={viewBox.cy + 18} className="fill-muted-foreground text-xs">
                      em atendimento
                    </tspan>
                  </text>
                );
              }}
            />
          </Pie>
        </PieChart>
      </ChartContainer>
      <ul className="min-w-40 flex-1 space-y-1">
        {slices.map((slice) => (
          <li key={slice.key}>
            <Link
              href={slice.href}
              className="-mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-1 text-sm transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden
                  className={cn(
                    "size-2 shrink-0 rounded-sm",
                    slice.key === "vencido" && "bg-destructive",
                    slice.key === "em_breve" && "bg-warning",
                    slice.key === "no_prazo" && "bg-muted-foreground/55",
                    slice.key === "sem_prazo" && "bg-border",
                  )}
                />
                <span className="truncate text-foreground">{slice.label}</span>
                <LinkPending />
              </span>
              <span className={cn("shrink-0 font-medium tabular-nums", slice.key === "vencido" && slice.value > 0 ? "text-destructive" : "text-foreground")}>{slice.value}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
