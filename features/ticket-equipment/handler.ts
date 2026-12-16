import "server-only";
import { isPluginActive, type OperationResult } from "@venore/plugin-sdk";
import type { TicketEquipment } from "../../contracts/types";
import { loadPatrimonio } from "../../shared/patrimonio-bridge";
import { resolveRequester } from "../../shared/requester";
import { failure } from "../../shared/results";

const UNAVAILABLE = "A leitura de equipamentos não está disponível agora. Descreva o equipamento no texto do chamado.";

// Procura o equipamento que a pessoa leu (QR) ou digitou ao abrir um chamado. Quem responde é o plugin Patrimônio: ele
// só devolve equipamento de setor que liberou isso, e só o que identifica o bem.
export async function findEquipmentHandler(code: string): Promise<OperationResult<TicketEquipment>> {
  if (!(await isPluginActive("colabora"))) return failure("disabled", UNAVAILABLE);
  const requester = await resolveRequester();
  if (!requester.success) return requester;
  const patrimonio = await loadPatrimonio();
  if (!patrimonio) return failure("unavailable", UNAVAILABLE);
  return patrimonio.findTicketAsset(String(code ?? "").slice(0, 300));
}
