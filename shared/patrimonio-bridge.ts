import "server-only";
import { cache } from "react";
import type { ReactNode } from "react";
import { importActivePluginBarrel, type OperationResult } from "@venore/plugin-sdk";
import type { TicketEquipment } from "../contracts/types";

// Plugin Patrimônio (venore-plugin-fem-patrimonio): OPCIONAL e NÃO declarado no manifest daqui (é o Patrimônio que
// declara o Colabora como dependência opcional; as duas declarações formariam um ciclo). O barrel dele só carrega
// quando está instalado e ativo; sem ele, null e o bloco "Equipamento" some. Os tipos abaixo são o contrato ESTRUTURAL
// com o `index.ts` do Patrimônio (os dois plugins não importam um do outro). Mudar lá = mudar aqui.

export type PatrimonioBarrel = {
  /** Acha o equipamento pelo que a pessoa leu ou digitou (QR, etiqueta antiga ou número de patrimônio). */
  findTicketAsset: (code: unknown) => Promise<OperationResult<TicketEquipment>>;
  /** Dos ids pedidos, os equipamentos que podem aparecer num chamado. */
  getTicketAssets: (assetIds: unknown) => Promise<TicketEquipment[]>;
  /** Liga os equipamentos ao chamado recém-aberto. */
  linkTicketAssets: (input: { assetIds: unknown; ticket: { id: number; number: string; title: string } }) => Promise<OperationResult<TicketEquipment[]>>;
  /** Equipamentos citados num chamado. */
  listTicketAssets: (ticketId: unknown) => Promise<TicketEquipment[]>;
  /** Botão "Ler etiqueta com a câmera": ao ler, dispara `TICKET_ASSET_READ_EVENT` na janela com o texto em `detail`. */
  TicketAssetScanner: () => ReactNode;
  TICKET_ASSET_READ_EVENT: string;
  MAX_TICKET_ASSETS: number;
};

/** null também quando o Patrimônio instalado é anterior à ligação com o Colabora (sem estas funções no barrel). */
export const loadPatrimonio = cache(async (): Promise<PatrimonioBarrel | null> => {
  const barrel = await importActivePluginBarrel<Partial<PatrimonioBarrel>>("patrimonio");
  if (!barrel?.findTicketAsset || !barrel.getTicketAssets || !barrel.linkTicketAssets || !barrel.listTicketAssets || !barrel.TicketAssetScanner || !barrel.TICKET_ASSET_READ_EVENT) return null;
  return barrel as PatrimonioBarrel;
});
