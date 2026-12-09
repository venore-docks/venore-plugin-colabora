import { beginOperation, endOperation } from "@venore/plugin-sdk/observability";
import { UNASSIGNED_OWNER_ID, canWorkTicket } from "../../shared/access-rules";
import { writeAs } from "../../shared/act-as";
import { escapeHtml, toZammadValues, validateFields } from "../../shared/answers";
import { resolveChildTarget } from "../../shared/child-target";
import { transferTargetsFor } from "../../shared/directory";
import { flowStepOf } from "../../shared/flow";
import { resolveForm } from "../../shared/form";
import { formatGroupName } from "../../shared/format";
import { loadAgentOptions, loadTicketForViewer } from "../../shared/own-ticket";
import type { Requester } from "../../shared/requester";
import { failure } from "../../shared/results";
import { loadSchema } from "../../shared/schema";
import { transferBlock, transferGroupsAllowedByZammad, transferNote, transferTargetStep, validateTransferReason } from "../../shared/sector-transfer";
import { describeState } from "../../shared/ticket-state";
import { missingForChange } from "../../shared/transition";
import { zammadRequest } from "../../shared/zammad-client";
import type { TransferSectorInput, TransferSectorResult } from "./types";

// Transfere o chamado para outro setor (regras em shared/sector-transfer.ts). Destino e formulário saem de
// resolveChildTarget (modo "sector"): a mesma lista de setores, a mesma checagem de quem pode (responsável ou gestor) e
// os mesmos campos do diálogo, sempre remontados AQUI com as respostas. Um único PUT, em nome de quem transfere:
// group_id + campos do destino + fila (owner 1) + Novo + nota interna com o motivo.
export async function transferSector(requester: Requester, input: TransferSectorInput): Promise<TransferSectorResult> {
  const handle = beginOperation({ useCase: "colabora.transfer-sector", actor: { id: requester.actorId, type: "user" }, kind: "write" });
  const finish = (result: TransferSectorResult) => {
    endOperation(handle, result);
    return result;
  };

  const reasonError = validateTransferReason(input.reason);
  if (reasonError) return finish(failure("invalid_reason", reasonError));

  const target = await resolveChildTarget(requester, { parentId: input.ticketId, mode: "sector", groupId: input.groupId });
  if (!target.success) return finish(target);
  const { parent: ticket, supervisor, groupId, form } = target.data;
  const meId = requester.zammadUser.id;
  const state = describeState(ticket.state ?? "");
  const blocked = transferBlock({ mode: "agent", supervisor, worker: canWorkTicket("agent", ticket.owner_id, meId), closed: state.closed, step: state.step });
  if (blocked) return finish(failure("transfer_not_allowed", blocked));
  // O Zammad só aceita trocar o grupo se quem troca puder criar chamado no destino (só leitura é recusado).
  if (!(await transferTargetsFor(requester)).includes(groupId)) {
    return finish(failure("transfer_not_allowed", "Você não tem acesso para abrir chamados nesse setor. Peça ao gestor dele ou ao administrador."));
  }

  const resolved = resolveForm(form.rules, form.groupId, form.presentation, input.answers ?? {});
  const { fields, answers } = resolved;
  const firstError = Object.entries(validateFields(fields, answers))[0];
  if (firstError) {
    const label = fields.find((field) => field.name === firstError[0])?.label ?? firstError[0];
    return finish(failure("invalid_answer", `"${label}": ${firstError[1]}`));
  }

  const body: Record<string, unknown> = { group_id: groupId, owner_id: UNASSIGNED_OWNER_ID, ...resolved.fixed, ...toZammadValues(fields, answers) };
  const options = await loadAgentOptions();
  const states = options.success ? options.data.states : [];
  const targetStep = transferTargetStep(state.step, states.some((candidate) => flowStepOf(candidate.name) === "novo"));
  const novo = targetStep ? states.find((candidate) => flowStepOf(candidate.name) === targetStep) : undefined;
  if (novo) body.state_id = novo.id;

  // O Zammad aplica os obrigatórios da tela de edição também na API (422): melhor avisar antes, com o nome do campo.
  const schema = await loadSchema();
  if (schema.success) {
    // Core Workflows de grupo na tela de edição (ex.: grupos ocultos para quem tem função de cliente): o Zammad recusa
    // o group_id fora da lista com "Invalid value".
    const allowed = transferGroupsAllowedByZammad(schema.data, requester.zammadUser.role_ids);
    if (allowed && !allowed.has(groupId)) {
      return finish(
        failure("transfer_not_allowed", "O Zammad não deixa você mandar chamados para esse setor (regra de grupos por função). Peça ao administrador do Zammad para liberar o setor na sua função."),
      );
    }
    const missing = missingForChange(schema.data, ticket as unknown as Record<string, unknown>, body, { roleIds: requester.zammadUser.role_ids, userId: meId });
    if (missing.length > 0) {
      return finish(failure("missing_fields", `Para transferir, o Zammad exige: ${missing.map((field) => field.label).join(", ")}. Peça ao administrador do setor para preencher.`));
    }
  }

  const from = formatGroupName(ticket.group);
  const destination = schema.success ? schema.data.groups.find((group) => group.id === groupId) : undefined;
  const to = destination ? formatGroupName(destination.name) : form.label;
  const note = transferNote({ from, to, by: requester.name ?? requester.email, reason: input.reason });
  body.article = {
    subject: `Transferido para ${to}`,
    body: note.split("\n").map((line) => `<p>${escapeHtml(line)}</p>`).join(""),
    content_type: "text/html",
    type: "note",
    internal: true,
  };

  const updated = await zammadRequest<unknown>(`tickets/${ticket.id}`, { method: "PUT", body, onBehalfOf: writeAs(requester), timeoutMs: 30000 });
  if (!updated.success) return finish(updated);

  // Quem não atende o setor de destino deixa de enxergar o chamado: a tela leva para o início em vez de "não encontrado".
  const after = await loadTicketForViewer(requester, ticket.id, true).catch(() => null);
  return finish({ success: true, data: { groupLabel: to, canFollow: Boolean(after?.success) } });
}
