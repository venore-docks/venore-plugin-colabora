"use client";

import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@venore/plugin-sdk/ui";

export type BalanceChartDatum = { label: string; open: number };

const config: ChartConfig = { open: { label: "Em aberto", color: "var(--primary)" } };

// Chamados em aberto ao longo do período: a linha sobe quando entra mais do que sai e desce no contrário.
export function BalanceChart({ data, compact = false }: { data: BalanceChartDatum[]; compact?: boolean }) {
  // Compacto: só a curva, dentro de um indicador (sem eixos nem grade); o valor de cada ponto continua no tooltip.
  if (compact) {
    return (
      <ChartContainer config={config} className="aspect-auto h-10 w-full" aria-label="Chamados em aberto ao longo do período">
        <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
          <YAxis hide domain={["dataMin - 3", "dataMax + 3"]} />
          <ChartTooltip cursor={{ stroke: "var(--border)" }} content={<ChartTooltipContent />} />
          <Area dataKey="open" type="monotone" stroke="var(--color-open)" strokeWidth={2} fill="var(--color-open)" fillOpacity={0.12} isAnimationActive={false} />
        </AreaChart>
      </ChartContainer>
    );
  }
  return (
    <ChartContainer config={config} className="aspect-auto h-48 w-full" aria-label="Chamados em aberto ao longo do período">
      <AreaChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} tick={{ fontSize: 11 }} minTickGap={16} />
        <YAxis tickLine={false} axisLine={false} tickMargin={4} width={32} allowDecimals={false} domain={["dataMin - 5", "dataMax + 5"]} tick={{ fontSize: 11 }} />
        <ChartTooltip cursor={{ stroke: "var(--border)" }} content={<ChartTooltipContent />} />
        <Area dataKey="open" type="monotone" stroke="var(--color-open)" strokeWidth={2} fill="var(--color-open)" fillOpacity={0.14} isAnimationActive={false} />
      </AreaChart>
    </ChartContainer>
  );
}
