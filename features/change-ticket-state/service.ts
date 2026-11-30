import { beginOperation, endOperation } from "@venore/plugin-sdk/observability";
import { canManageTicketState, loadOwnTicket, resolveStateId } from "../../shared/own-ticket";
import { writeAs } from "../../shared/act-as";
import type { Requester } from "../../shared/requester";
import { failure } from "../../shared/results";
import { describeState } from "../../shared/ticket-state";
import { zammadRequest } from "../../shared/zammad-client";
import type { ChangeTicketStateInput, ChangeTicketStateResult } from "./types";

export async function changeTicketState(requester: Requester, input: ChangeTicketStateInput): Promise<ChangeTicketStateResult> {
  const handle = beginOperation({ useCase: `colabora.${input.action}-ticket`, actor: { id: requester.actorId, type: "user" }, kind: "write" });
  const finish = (result: ChangeTicketStateResult) => {
    endOperation(handle, result);
    return result;
  };
  if (input.action !== "close" && input.action !== "reopen") return finish(failure("invalid_action", "Ação inválida."));

  if (!(await canManageTicketState(requester))) {
    return finish(failure("forbidden_state_change", "Só a equipe do setor pode encerrar ou reabrir chamados. Para continuar o assunto, responda na conversa."));
  }
  const ticket = await loadOwnTicket(requester, input.ticketId);
  if (!ticket.success) return finish(ticket);
  const described = describeState(ticket.data.state ?? "");
  // No fluxo da FEM o solicitante não encerra nem reabre: usa os botões de decisão (customer-respond).
  if (described.step) {
    return finish(failure("flow_managed", "Este chamado segue o fluxo de atendimento do setor: use os botões de decisão do chamado."));
  }
  const closed = described.closed;
  if (input.action === "close" && closed) return finish({ success: true, data: { closed: true } });
  if (input.action === "reopen" && !closed) return finish({ success: true, data: { closed: false } });

  const stateId = await resolveStateId(input.action === "close" ? "closed" : "new");
  if (!stateId.success) return finish(stateId);
  const updated = await zammadRequest(`tickets/${ticket.data.id}`, {
    method: "PUT",
    onBehalfOf: writeAs(requester),
    body: { state_id: stateId.data },
  });
  if (!updated.success) return finish(updated);
  return finish({ success: true, data: { closed: input.action === "close" } });
}
