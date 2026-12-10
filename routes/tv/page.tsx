import type { Metadata } from "next";
import { isPluginActive } from "@venore/plugin-sdk";
import { getBrandConfig } from "@venore/plugin-sdk/brand";
import { readTvSession } from "../../shared/tv-auth";
import { PinPad } from "../views/tv/pin-pad";
import { TvBoard } from "../views/tv/tv-board";

// /ext/colabora/app/tv: o quadro do setor para TV (v1.39.0). Área standalone, sem a casca do Venore Docks e SEM login de
// pessoa: quem entra é o aparelho, pelo PIN (shared/tv-auth.ts). Sem pareamento válido mostra o teclado; com ele, o quadro
// (que busca os dados pela rota /api/colabora/tv/board, também conferida a cada chamada).
export async function tvMetadata(): Promise<Metadata> {
  return { title: "Quadro do setor", robots: { index: false, follow: false } };
}

export default async function ColaboraTvPage() {
  const shell = "dark fixed inset-0 z-50 overflow-hidden bg-background text-foreground [container-type:inline-size]";
  if (!(await isPluginActive("colabora"))) {
    return (
      <div className={`${shell} grid place-items-center`}>
        <p className="text-muted-foreground">O plugin Colabora está desativado.</p>
      </div>
    );
  }
  const [session, brand] = await Promise.all([readTvSession().catch(() => null), getBrandConfig().catch(() => null)]);
  return <div className={shell}>{session ? <TvBoard /> : <PinPad brand={{ name: brand?.siteName ?? "", logoUrl: brand?.logoUrl ?? null }} />}</div>;
}
