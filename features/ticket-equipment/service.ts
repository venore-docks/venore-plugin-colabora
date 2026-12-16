import type { OperationResult } from "@venore/plugin-sdk";
import type { TicketEquipment } from "../../contracts/types";
import { failure } from "../../shared/results";

// Inclui um equipamento (plugin Patrimônio) num chamado que já existe. Só a equipe: o agente com o chamado, ou o
// gestor/admin que o enxerga. Quem diz qual é o equipamento, e se ele pode aparecer em chamado, é o Patrimônio.

export type EquipmentAddPort = {
  findTicketAsset: (code: unknown) => Promise<OperationResult<TicketEquipment>>;
  listTicketAssets: (ticketId: unknown) => Promise<TicketEquipment[]>;
  linkTicketAssets: (input: { assetIds: unknown; ticket: { id: number; number: string; title: string } }) => Promise<OperationResult<TicketEquipment[]>>;
  max: number;
};

/** O chamado como o servidor acabou de ler, já conferido que a pessoa o enxerga. */
export type EquipmentTicket = { id: number; number: string; title: string; closed: boolean; team: boolean };

export const EQUIPMENT_TEAM_ONLY = "Só a equipe que atende o chamado inclui equipamento nele.";
export const EQUIPMENT_CLOSED = "Este chamado está encerrado. Reabra para incluir um equipamento.";
export const EQUIPMENT_DUPLICATE = "Este equipamento já está no chamado.";
export const EQUIPMENT_NOT_LINKED = "Não foi possível incluir o equipamento. Tente de novo.";

export async function addTicketEquipment(ticket: EquipmentTicket, code: unknown, port: EquipmentAddPort): Promise<OperationResult<TicketEquipment>> {
  if (!ticket.team) return failure("equipment_team_only", EQUIPMENT_TEAM_ONLY);
  if (ticket.closed) return failure("equipment_ticket_closed", EQUIPMENT_CLOSED);
  const found = await port.findTicketAsset(String(code ?? "").slice(0, 300));
  if (!found.success) return found;
  const current = await port.listTicketAssets(ticket.id);
  if (current.some((item) => item.id === found.data.id)) return failure("equipment_duplicate", EQUIPMENT_DUPLICATE);
  if (current.length >= port.max) return failure("equipment_limit", `Um chamado leva até ${port.max} equipamentos.`);
  const linked = await port.linkTicketAssets({ assetIds: [found.data.id], ticket: { id: ticket.id, number: ticket.number, title: ticket.title } });
  if (!linked.success) return linked;
  if (!linked.data.some((item) => item.id === found.data.id)) return failure("equipment_not_linked", EQUIPMENT_NOT_LINKED);
  return { success: true, data: found.data };
}
