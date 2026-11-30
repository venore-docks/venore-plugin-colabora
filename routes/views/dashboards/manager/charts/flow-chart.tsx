"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@venore/plugin-sdk/ui";

export type FlowChartDatum = { label: string; entered: number; finished: number };

// Entraram (neutro) e finalizados (cor do tema) lado a lado: quando a barra neutra passa a colorida por semanas
// seguidas, a equipe não está dando conta.
const config: ChartConfig = {
  entered: { label: "Entraram", color: "var(--muted-foreground)" },
  finished: { label: "Finalizados", color: "var(--primary)" },
};

export function FlowChart({ data, granularity }: { data: FlowChartDatum[]; granularity: "dia" | "semana" }) {
  return (
    <ChartContainer config={config} className="aspect-auto h-56 w-full" aria-label={`Chamados que entraram e que foram finalizados, por ${granularity}`}>
      <BarChart data={data} barGap={2} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} tick={{ fontSize: 11 }} minTickGap={8} />
        <YAxis tickLine={false} axisLine={false} tickMargin={4} width={28} allowDecimals={false} tick={{ fontSize: 11 }} />
        <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltipContent labelFormatter={(label) => (granularity === "semana" ? `Semana de ${label}` : String(label))} />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="entered" fill="var(--color-entered)" fillOpacity={0.55} radius={3} maxBarSize={22} />
        <Bar dataKey="finished" fill="var(--color-finished)" radius={3} maxBarSize={22} />
      </BarChart>
    </ChartContainer>
  );
}
