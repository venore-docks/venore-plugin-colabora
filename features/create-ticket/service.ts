import { getBrandConfig } from "@venore/plugin-sdk/brand";
import { beginOperation, endOperation } from "@venore/plugin-sdk/observability";
import {
  composeBody,
  equipmentLine,
  hasSubsectors,
  toZammadValues,
  validateAttachments,
  validateDescription,
  validateFields,
  validateTitle,
} from "../../shared/answers";
import { isSectorVisible, type AudienceViewer } from "../../shared/audience";
import { buildSectorForms, resolveForm } from "../../shared/form";
import { writeAs } from "../../shared/act-as";
import { rememberTicketNumber } from "../../shared/ticket-number-registry";
import type { Requester } from "../../shared/requester";
import { viewerMode } from "../../shared/access-rules";
import { managedGroupsFor, staffRoleFor } from "../../shared/directory";
import { decideCustomer, openedByFooter, personName } from "../../shared/requester-choice";
import { failure } from "../../shared/results";
import { loadSchema } from "../../shared/schema";
import { SELF_RESOLVED_FIELD, fieldsUntilTip, resolvedTip, selfResolvedDescription, selfResolvedTitle } from "../../shared/self-service";
import { readWizardConfig } from "../../shared/wizard-config";
import { zammadRequest } from "../../shared/zammad-client";
import type { CreateTicketInput, CreateTicketResult, EquipmentPort } from "./types";

type CreatedTicketResponse = { id: number; number: string };
type ZammadCustomer = { id: number; firstname?: string | null; lastname?: string | null; email?: string | null; active?: boolean };

export async function createTicket(requester: Requester, input: CreateTicketInput, viewer: AudienceViewer, equipmentPort: EquipmentPort | null = null): Promise<CreateTicketResult> {
  const handle = beginOperation({ useCase: "colabora.create-ticket", actor: { id: requester.actorId, type: "user" }, kind: "write" });
  const finish = (result: CreateTicketResult) => {
    endOperation(handle, result);
    return result;
  };

  const schema = await loadSchema();
  if (!schema.success) return finish(schema);
  const config = await readWizardConfig();
  // O formulário é remontado aqui (nunca confiamos na lista de campos do navegador): mesmo setor,
  // mesmas regras, mesmos papéis da pessoa no Zammad.
  // A audiência (grupos de pessoas) vale aqui também: o navegador não decide quais setores pode usar.
  const tree = schema.data.groups.map((group) => ({ groupId: group.id, parentId: group.parent_id }));
  if (!isSectorVisible(input.groupId, tree, config, viewer)) {
    return finish(failure("sector_not_allowed", "Este setor não recebe chamados de você."));
  }
  const { sectors, rules } = buildSectorForms(schema.data, config, { roleIds: requester.zammadUser.role_ids, viewer });
  const sector = sectors.find((candidate) => candidate.groupId === input.groupId);
  if (!sector) return finish(failure("sector_unavailable", "Este setor não recebe chamados por aqui. Escolha outro."));
  // Setor com subdivisões exige o assunto (subgrupo): o navegador não pode mandar o chamado para o pai.
  if (hasSubsectors(sectors, sector.groupId)) {
    return finish(failure("subsector_required", `Escolha o assunto em ${sector.label} para continuar.`));
  }

  // Campos COM as respostas: as regras condicionadas a valores (ex.: ferramenta_portal quando sistema_afetado =
  // portal) valem aqui também; resposta de campo oculto ou opção não permitida sai antes de validar.
  const resolved = resolveForm(rules, sector.groupId, sector.presentation, input.answers);
  const { answers } = resolved;
  // Sim numa dica (`dica_*`): o chamado nasce resolvido. Título e descrição são gerados aqui (a pessoa não chegou ao
  // Pedido) e só valem os campos até a dica — o resto não foi perguntado. Quem decide é esta remontagem, não o navegador.
  const tip = resolvedTip(resolved.fields, answers);
  const fields = tip ? fieldsUntilTip(resolved.steps, tip.name) : resolved.fields;
  const description = tip ? selfResolvedDescription(tip) : input.description;
  if (!tip) {
    const titleError = validateTitle(input.title);
    if (titleError) return finish(failure("invalid_title", titleError));
    const descriptionError = validateDescription(input.description);
    if (descriptionError) return finish(failure("invalid_description", descriptionError));
  }
  const fieldErrors = validateFields(fields, answers);
  const firstError = Object.entries(fieldErrors)[0];
  if (firstError) {
    const label = fields.find((field) => field.name === firstError[0])?.label ?? firstError[0];
    return finish(failure("invalid_answer", `"${label}": ${firstError[1]}`));
  }
  const attachmentError = validateAttachments(input.attachments);
  if (attachmentError) return finish(failure("invalid_attachments", attachmentError));

  // Solicitante: quem abre, ou outra pessoa escolhida pela equipe do setor (conferido aqui, não no navegador).
  const selfId = requester.zammadUser.id;
  const chosenId = input.customerId ?? null;
  const allowedGroupIds = chosenId !== null && chosenId !== selfId ? await managedGroupsFor(requester) : [];
  const decision = decideCustomer({ selfId, chosenId, groupId: sector.groupId, allowedGroupIds });
  if (!decision.ok) return finish(failure(decision.code, decision.message));
  let onBehalfOf: string | null = null;
  if (decision.onBehalf) {
    const customer = await zammadRequest<ZammadCustomer>(`users/${decision.customerId}`);
    if (!customer.success || !customer.data || customer.data.active === false) {
      return finish(failure("invalid_requester", "Não encontramos essa pessoa no Zammad, ou a conta dela está desativada. Escolha outra pessoa."));
    }
    onBehalfOf = personName(customer.data);
  }

  // Equipamentos: só em setor que pede, e só os que o Patrimônio confirma (o navegador manda apenas os ids).
  const equipment = equipmentPort && sector.askEquipment && !tip ? await equipmentPort.getTicketAssets(input.equipmentIds ?? []).catch(() => []) : [];

  const brand = await getBrandConfig();
  const parentLabel = sector.parentId !== null ? sectors.find((candidate) => candidate.groupId === sector.parentId)?.label : undefined;
  const title = tip ? selfResolvedTitle([parentLabel, sector.label].filter(Boolean).join(" > ")) : input.title.trim();
  // O gatilho do Zammad ("Colabora - Resolvido na abertura") encerra o chamado ao ver esta marca. Sem o campo no Zammad, o
  // chamado é criado normalmente (em aberto) e a equipe o encerra.
  const flagExists = schema.data.attributes.some((attribute) => attribute.name === SELF_RESOLVED_FIELD && attribute.active);
  const payload = {
    title,
    group_id: sector.groupId,
    customer_id: decision.customerId,
    ...resolved.fixed,
    ...toZammadValues(fields, answers),
    ...(tip && flagExists ? { [SELF_RESOLVED_FIELD]: true } : {}),
    article: {
      subject: title,
      body: composeBody(description, fields, answers, openedByFooter(brand.siteName, requester.name ?? requester.email, onBehalfOf), equipment.map(equipmentLine)),
      content_type: "text/html",
      type: "web",
      // A abertura fala sempre pelo SOLICITANTE, mesmo escrita pela equipe (também em nome de outra pessoa). Sem isto, o Zammad trata a mensagem de um
      // agente/gestor como resposta de agente e tira o chamado de "Novo" para o estado padrão de acompanhamento
      // (na FEM, "Em andamento"), sem responsável e sem passar pela análise do gestor.
      sender: "Customer",
      internal: false,
      // Em nome de outra pessoa: o Zammad a trata como AUTORA da mensagem (`from` e rótulo); `created_by` segue sendo quem
      // registrou. Ele preencheria sozinho, MENOS quando as duas pessoas são de uma mesma organização compartilhada.
      ...(decision.onBehalf ? { origin_by_id: decision.customerId } : {}),
      attachments: input.attachments.map((file) => ({
        filename: file.filename,
        data: file.base64,
        "mime-type": file.mimeType || "application/octet-stream",
      })),
    },
  };

  const created = await zammadRequest<CreatedTicketResponse>("tickets", {
    method: "POST",
    body: payload,
    onBehalfOf: writeAs(requester),
    timeoutMs: 45000,
  });
  if (!created.success) return finish(created);
  // Antes de responder: o link "Acompanhar este chamado" já precisa abrir.
  await rememberTicketNumber({ id: created.data.id, number: String(created.data.number) });

  // O chamado já existe: uma falha ao guardar a ligação não o desfaz (o equipamento está escrito no pedido).
  if (equipmentPort && equipment.length > 0) {
    await equipmentPort.linkTicketAssets({ assetIds: equipment.map((item) => item.id), ticket: { id: created.data.id, number: String(created.data.number), title } }).catch(() => null);
  }

  // Em nome de outra pessoa, o chamado nasce na fila (sem responsável): pela regra de leitura (`viewerMode`), só gestor
  // e admin o enxergam já; um agente, quando for atribuído a ele. A tela de sucesso diz isso em vez de um link que daria 404.
  const canFollow =
    !decision.onBehalf ||
    viewerMode({ customerId: decision.customerId, ownerId: null, meId: selfId, role: await staffRoleFor(requester), asAgent: true }) !== null;

  return finish({ success: true, data: { id: created.data.id, number: String(created.data.number), selfResolved: tip !== null, onBehalfOf, canFollow } });
}
