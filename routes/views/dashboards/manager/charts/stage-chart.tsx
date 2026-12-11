"use client";

import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@venore/plugin-sdk/ui";

export type StageChartDatum = { label: string; hours: number; tickets: number; turn: "equipe" | "solicitante"; bottleneck: boolean };

const config: ChartConfig = {
  hours: { label: "Média", color: "var(--muted-foreground)" },
};

const hoursLabel = (value: unknown) => `${Number(value).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`;

// Tempo médio por etapa, barras horizontais (cabem no celular). Vermelho só no gargalo da equipe; a vez do solicitante
// fica mais clara. Clicar leva aos Tempos do setor.
// `team`: cor das barras da equipe (padrão neutro; a Visão da direção usa a cor do tema e não destaca gargalo).
export function StageChart({ data, href, unit, highlightBottleneck = true, team = "var(--color-hours)" }: { data: StageChartDatum[]; href?: string; unit: string; highlightBottleneck?: boolean; team?: string }) {
  const router = useRouter();
  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height: data.length * 30 + 24 }} aria-label={`Tempo médio em cada etapa, em horas ${unit}`}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 44, left: 0, bottom: 0 }} onClick={href ? () => router.push(href) : undefined} className={href ? "cursor-pointer" : undefined}>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} tickFormatter={(value) => `${value} h`} />
        <YAxis type="category" dataKey="label" tickLine={false} axisLine={false} width={132} tick={{ fontSize: 12 }} interval={0} />
        <ChartTooltip
          cursor={{ fill: "var(--muted)", opacity: 0.5 }}
          content={
            <ChartTooltipContent
              formatter={(value, _name, item) => {
                const datum = item.payload as StageChartDatum;
                return (
                  <span className="text-foreground">
                    {hoursLabel(value)} {unit} em média · {datum.tickets} {datum.tickets === 1 ? "chamado" : "chamados"}
                    {datum.turn === "solicitante" ? " · vez do solicitante" : ""}
                  </span>
                );
              }}
            />
          }
        />
        <Bar dataKey="hours" radius={3} maxBarSize={18} isAnimationActive={false}>
          {data.map((datum) => (
            <Cell
              key={datum.label}
              fill={highlightBottleneck && datum.bottleneck ? "var(--destructive)" : datum.turn === "solicitante" ? "var(--color-hours)" : team}
              fillOpacity={highlightBottleneck && datum.bottleneck ? 1 : datum.turn === "solicitante" ? 0.3 : team === "var(--color-hours)" ? 0.7 : 1}
            />
          ))}
          <LabelList dataKey="hours" position="right" className="fill-foreground" fontSize={11} formatter={hoursLabel} />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
