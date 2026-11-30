"use client";

import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@venore/plugin-sdk/ui";

export type LoadChartDatum = {
  name: string;
  href: string;
  em_andamento: number;
  atribuido: number;
  em_pausa: number;
  aguardando_solicitante: number;
  outros: number;
};

// O que cada um tem em aberto, pelo estado. Em pausa em âmbar (parado pede atenção); esperando o solicitante bem claro
// (não é trabalho do agente agora).
const config: ChartConfig = {
  em_andamento: { label: "Em andamento", color: "var(--primary)" },
  atribuido: { label: "Atribuído", color: "var(--muted-foreground)" },
  em_pausa: { label: "Em pausa", color: "var(--warning)" },
  aguardando_solicitante: { label: "Aguard. solicitante", color: "var(--muted-foreground)" },
  outros: { label: "Outros", color: "var(--border)" },
};

const SEGMENTS = [
  { key: "em_andamento", opacity: 1 },
  { key: "atribuido", opacity: 0.7 },
  { key: "em_pausa", opacity: 1 },
  { key: "aguardando_solicitante", opacity: 0.3 },
  { key: "outros", opacity: 1 },
] as const;

export function LoadChart({ data, average }: { data: LoadChartDatum[]; average: number }) {
  const router = useRouter();
  const used = SEGMENTS.filter((segment) => data.some((row) => row[segment.key] > 0));
  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height: data.length * 34 + 56 }} aria-label="Chamados abertos de cada agente, por estado">
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" tickLine={false} axisLine={false} allowDecimals={false} tick={{ fontSize: 11 }} />
        <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} width={120} tick={{ fontSize: 12 }} interval={0} />
        <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        {average > 0 && <ReferenceLine x={average} stroke="var(--muted-foreground)" strokeDasharray="3 3" ifOverflow="extendDomain" />}
        {used.map((segment) => (
          <Bar
            key={segment.key}
            dataKey={segment.key}
            stackId="carga"
            fill={`var(--color-${segment.key})`}
            fillOpacity={segment.opacity}
            maxBarSize={18}
            isAnimationActive={false}
            className="cursor-pointer"
            onClick={(entry: { payload?: LoadChartDatum }) => {
              if (entry?.payload?.href) router.push(entry.payload.href);
            }}
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
}
