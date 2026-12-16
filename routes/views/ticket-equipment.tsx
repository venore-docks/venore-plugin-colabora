import Link from "next/link";
import type { ReactNode } from "react";
import { loadPatrimonio } from "../../shared/patrimonio-bridge";

// Equipamentos citados no chamado (plugin Patrimônio, opcional). Quem chega aqui já pode ver o chamado. O link leva à
// ficha no Patrimônio, que só abre para quem atua no setor do equipamento; para os demais é só a identificação.
export async function TicketEquipmentSection({ ticketId, agent, heading }: { ticketId: number; agent: boolean; heading: (count: number) => ReactNode }) {
  let items: Awaited<ReturnType<NonNullable<Awaited<ReturnType<typeof loadPatrimonio>>>["listTicketAssets"]>> = [];
  try {
    const patrimonio = await loadPatrimonio();
    if (!patrimonio) return null;
    items = await patrimonio.listTicketAssets(ticketId);
  } catch {
    // O Patrimônio fora do ar não derruba o chamado.
    return null;
  }
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="secao-equipamento" className="space-y-3">
      {heading(items.length)}
      <ul className="divide-y rounded-lg border bg-card">
        {items.map((item) => (
          <li key={item.id} className="space-y-0.5 px-4 py-3 text-sm">
            {agent ? (
              <Link href={item.href} className="block font-medium text-foreground hover:underline">
                {item.assetNumber} · {item.name}
              </Link>
            ) : (
              <span className="block font-medium text-foreground">
                {item.assetNumber} · {item.name}
              </span>
            )}
            <span className="block text-xs text-muted-foreground">
              {item.locationName} · {item.sectorName}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
