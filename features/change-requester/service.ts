import { beginOperation, endOperation } from "@venore/plugin-sdk/observability";
import { viewerMode } from "../../shared/access-rules";
import { writeAs } from "../../shared/act-as";
import { managedGroupsFor } from "../../shared/directory";
import { loadTicketForViewer } from "../../shared/own-ticket";
import type { Requester } from "../../shared/requester";
import { decideRequesterChange, personName, requesterChangeBlock } from "../../shared/requester-choice";
import { failure } from "../../shared/results";
import { describeState } from "../../shared/ticket-state";
import { zammadRequest } from "../../shared/zammad-client";
import type { ChangeRequesterInput, ChangeRequesterResult } from "./types";

type ZammadCustomer = { id: number; firstname?: string | null; lastname?: string | null; email?: string | null; active?: boolean };

// Troca o solicitante (`customer_id`) de um chamado aberto. A escrita vai ao Zammad em nome de quem altera: valem as
// permissões dele (acesso `change` ao grupo) e o histórico do Zammad registra quem trocou. O Zammad ajusta a organização
// do chamado sozinho ao salvar.
export async function changeRequester(requester: Requester, input: ChangeRequesterInput): Promise<ChangeRequesterResult> {
  const handle = beginOperation({ useCase: "colabora.change-requester", actor: { id: requester.actorId, type: "user" }, kind: "write" });
  const finish = (result: ChangeRequesterResult) => {
    endOperation(handle, result);
    return result;
  };

  // Lê como equipe: quem abriu o chamado para si e não é o responsável o enxerga como solicitante, e também pode trocar.
  const viewed = await loadTicketForViewer(requester, input.ticketId, true);
  if (!viewed.success) return finish(viewed);
  const { ticket, mode, role } = viewed.data;

  const blocked = requesterChangeBlock({
    mode,
    ticketGroupId: ticket.group_id,
    managedGroupIds: await managedGroupsFor(requester),
    closed: describeState(ticket.state ?? "").closed,
  });
  if (blocked) return finish(failure("requester_change_not_allowed", blocked));

  const decision = decideRequesterChange({ currentId: ticket.customer_id, chosenId: input.customerId });
  if (!decision.ok) return finish(failure(decision.code, decision.message));

  const customer = await zammadRequest<ZammadCustomer>(`users/${input.customerId}`);
  if (!customer.success || !customer.data || customer.data.active === false) {
    return finish(failure("invalid_requester", "Não encontramos essa pessoa no Zammad, ou a conta dela está desativada. Escolha outra pessoa."));
  }

  const updated = await zammadRequest<unknown>(`tickets/${ticket.id}`, {
    method: "PUT",
    body: { customer_id: input.customerId },
    onBehalfOf: writeAs(requester),
    timeoutMs: 30000,
  });
  if (!updated.success) return finish(updated);

  const canFollow = viewerMode({ customerId: input.customerId, ownerId: ticket.owner_id, meId: requester.zammadUser.id, role, asAgent: true, managesGroup: true }) !== null;
  return finish({ success: true, data: { name: personName(customer.data), canFollow } });
}
