"use client";

import { useState } from "react";
import type { StageBar } from "../../shared/manager-insights";
import { Legend, Panel } from "./director-panel";
import { StageChart } from "./dashboards/manager/charts/stage-chart";

// Tempo médio em cada etapa: o geral da instituição ou o de um setor, pelo seletor.
export function DirectorStages({ general, byArea, areas, days, unit }: { general: StageBar[] | null; byArea: Record<string, StageBar[]>; areas: { key: string; label: string }[]; days: number; unit: string }) {
  const [scope, setScope] = useState("");
  const bars = scope === "" ? general : (byArea[scope] ?? []);
  const data = (bars ?? []).map((bar) => ({ label: bar.label, hours: Math.round((bar.averageS / 3600) * 10) / 10, tickets: bar.tickets, turn: bar.turn, bottleneck: bar.bottleneck }));
  const options = areas.filter((area) => (byArea[area.key] ?? []).length > 0);
  return (
    <Panel
      title="Tempo médio em cada etapa"
      hint={`Horas ${unit}, nos últimos ${days} dias. Escolha um setor para ver só o dele.`}
      aside={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Legend items={[{ label: "Equipe", className: "bg-primary" }, { label: "Espera do solicitante", className: "bg-muted-foreground/30" }]} />
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="sr-only md:not-sr-only">Ver</span>
            <select value={scope} onChange={(event) => setScope(event.target.value)} className="rounded-md border bg-card px-2 py-1 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              <option value="">Geral</option>
              {options.map((area) => (
                <option key={area.key} value={area.key}>
                  {area.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      }
    >
      {bars === null ? (
        <p className="text-sm text-muted-foreground">Os registros de tempo estão indisponíveis agora. Os outros blocos seguem atualizados.</p>
      ) : data.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum tempo registrado no período ainda. Os registros completam sozinhos conforme o Colabora é usado.</p>
      ) : (
        <StageChart key={scope} data={data} unit={unit} highlightBottleneck={false} team="var(--primary)" />
      )}
    </Panel>
  );
}
