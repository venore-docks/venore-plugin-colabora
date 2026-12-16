"use server";

import { formatGroupName } from "../../shared/format";
import { revalidatePath } from "next/cache";
import { isPluginActive } from "@venore/plugin-sdk";
import { addTicketEquipment, agentUpdateTicket, syncSectorTimers, changeTicketState, createChildTicket, createTicket, findEquipment, getChildForm, customerRespond, getTicket, replyTicket, searchRequesters, searchTickets, changeRequester, transferSector, searchViewAsTargets, startViewAs, stopViewAs, setRoleView } from "../../index";
import type { SyncSectorTimersInput, SyncSectorTimersOutcome } from "../../index";
import type { AgentUpdateInput, AgentUpdateOutcome, AnswerValue, ChildFormData, CreateChildTicketInput, GetChildFormInput, CreatedTicket, ChangeRequesterOutcome, TransferSectorInput, TransferSectorOutcome, CustomerRespondInput, RequesterOption, TicketAttachment, ViewAsMode, ViewAsPerson } from "../../index";
import type { SearchHit, TicketEquipment, TicketFilter } from "../../index";
import type { ReplyOutcome } from "../../shared/reply-outcome";
import { APP_SURFACE, PORTAL_SURFACE } from "../../shared/routes";

// Toda action passa pelo handler do barrel (autorização + conta no Zammad lá dentro). Servem às DUAS
// superfícies (portal e app): ao mudar um chamado, as duas são revalidadas.
export type ZammadActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

const DISABLED = "A abertura de chamados está desativada.";

async function readAttachments(formData: FormData): Promise<TicketAttachment[]> {
  const attachments: TicketAttachment[] = [];
  for (const entry of formData.getAll("attachments")) {
    if (typeof entry === "string" || entry.size === 0) continue;
    const bytes = Buffer.from(await entry.arrayBuffer());
    attachments.push({ filename: entry.name || "anexo", mimeType: entry.type, size: bytes.byteLength, base64: bytes.toString("base64") });
  }
  return attachments;
}

// Tudo o que mostra chamados, nas DUAS superfícies (portal e app): listas, contagens, a página de cada agente
// (/equipe/:id), Tempos e a conversa (/chamado/:número). Por layout porque a conversa é aberta pelo NÚMERO e as
// actions só conhecem o id (v1.33.5: revalidar /chamado/id/:id não alcançava a página do número).
function revalidateLists(): void {
  for (const surface of [PORTAL_SURFACE, APP_SURFACE]) revalidatePath(surface.home, "layout");
}

// "Ver como" troca QUEM está olhando: nenhuma página guardada (listas, chamados, moldura) pode servir o que a pessoa
// anterior via. Invalida tudo, inclusive o cache do roteador do navegador (que o revalidatePath por página não alcança).
function revalidateEverything(): void {
  revalidatePath("/", "layout");
}

// Equipamento lido (QR) ou digitado ao abrir um chamado: quem responde é o plugin Patrimônio.
export async function findEquipmentAction(code: string): Promise<ZammadActionResult<TicketEquipment>> {
  const result = await findEquipment(code);
  return result.success ? { ok: true, data: result.data } : { ok: false, error: result.error.message };
}

// Equipe: inclui um equipamento num chamado que já existe (o servidor confere o chamado, quem pede e o equipamento).
export async function addTicketEquipmentAction(ticketId: number, code: string): Promise<ZammadActionResult<TicketEquipment>> {
  const result = await addTicketEquipment({ ticketId: Number(ticketId), code: String(code ?? "") });
  if (!result.success) return { ok: false, error: result.error.message };
  revalidateLists();
  return { ok: true, data: result.data };
}

// FormData: `payload` (JSON com groupId, title, description, answers) + `attachments` (arquivos).
export async function createTicketAction(formData: FormData): Promise<ZammadActionResult<CreatedTicket>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };

  let payload: { groupId?: unknown; title?: unknown; description?: unknown; answers?: unknown; customerId?: unknown; equipmentIds?: unknown };
  try {
    payload = JSON.parse(String(formData.get("payload") ?? "{}"));
  } catch {
    return { ok: false, error: "Formulário inválido. Recarregue a página e tente de novo." };
  }

  const answers =
    payload.answers && typeof payload.answers === "object" && !Array.isArray(payload.answers)
      ? (payload.answers as Record<string, AnswerValue | null>)
      : {};
  const result = await createTicket({
    groupId: Number(payload.groupId),
    title: String(payload.title ?? ""),
    description: String(payload.description ?? ""),
    answers,
    attachments: await readAttachments(formData),
    // Só número entra; o servidor confere se quem abre pode escolher outra pessoa neste setor.
    customerId: typeof payload.customerId === "number" ? payload.customerId : null,
    // Só ids em texto; o servidor confere com o Patrimônio se cada equipamento pode entrar no chamado.
    equipmentIds: Array.isArray(payload.equipmentIds) ? payload.equipmentIds.filter((id): id is string => typeof id === "string").slice(0, 10) : [],
  });
  if (!result.success) return { ok: false, error: result.error.message };
  revalidateLists();
  return { ok: true, data: result.data };
}

// "Abrir em nome de outra pessoa" (equipe do setor): busca contas do Zammad por nome ou e-mail.
export async function searchRequestersAction(term: string): Promise<ZammadActionResult<RequesterOption[]>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await searchRequesters(String(term ?? ""));
  return result.success ? { ok: true, data: result.data } : { ok: false, error: result.error.message };
}

// Busca de chamados (número, título, pessoa): a paleta do cabeçalho. O servidor aplica as regras de acesso.
export async function searchTicketsAction(term: string, filter: TicketFilter): Promise<ZammadActionResult<{ hits: SearchHit[]; recentOnly: boolean }>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await searchTickets({ term: String(term ?? ""), filter });
  return result.success ? { ok: true, data: result.data } : { ok: false, error: result.error.message };
}

// FormData: `ticketId`, `message`, `quoteArticleId?`, `asAgent?` ("1"), `internal?` ("1"), `outcome?` ("reply" | "wait" |
// "conclude", diálogo da resposta) + `attachments`.
export async function replyTicketAction(
  formData: FormData,
): Promise<ZammadActionResult<{ reopened: boolean; waiting: boolean; concluded: boolean; movedTo: string | null }>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const ticketId = Number(formData.get("ticketId"));
  const quoteId = Number(formData.get("quoteArticleId"));
  const result = await replyTicket({
    ticketId,
    quoteArticleId: Number.isInteger(quoteId) && quoteId > 0 ? quoteId : null,
    message: String(formData.get("message") ?? ""),
    attachments: await readAttachments(formData),
    asAgent: formData.get("asAgent") === "1",
    internal: formData.get("internal") === "1",
    outcome: parseOutcome(formData.get("outcome")),
  });
  if (!result.success) return { ok: false, error: result.error.message };
  revalidateLists();
  return { ok: true, data: result.data };
}

function parseOutcome(value: FormDataEntryValue | null): ReplyOutcome {
  return value === "wait" || value === "conclude" ? value : "reply";
}

// Resumo de um chamado para o diálogo "Analisar" da fila do gestor (carregado só quando o diálogo abre).
export type TicketPreview = {
  id: number;
  number: string;
  title: string;
  group: string;
  requesterName: string;
  createdAt: string;
  priorityLabel: string;
  stateLabel: string;
  text: string;
  answers: { label: string; value: string }[];
  attachments: number;
};

export async function ticketPreviewAction(ticketId: number): Promise<ZammadActionResult<TicketPreview>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await getTicket({ ticketId: Number(ticketId), asAgent: true });
  if (!result.success) return { ok: false, error: result.error.message };
  const ticket = result.data;
  const first = ticket.messages.find((message) => !message.internal) ?? ticket.messages[0] ?? null;
  return {
    ok: true,
    data: {
      id: ticket.id,
      number: ticket.number,
      title: ticket.title,
      group: formatGroupName(ticket.group),
      requesterName: ticket.requester.name,
      createdAt: ticket.createdAt,
      priorityLabel: ticket.priorityLabel,
      stateLabel: ticket.stateLabel,
      text: first?.text ?? "",
      answers: first?.answers ?? [],
      attachments: ticket.messages.reduce((total, message) => total + message.attachments.length, 0),
    },
  };
}

// Chamado filho (subtarefa no mesmo setor ou pedido a outro setor), vinculado ao chamado atual.
export async function createChildTicketAction(input: CreateChildTicketInput): Promise<ZammadActionResult<{ id: number; number: string }>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await createChildTicket({
    parentId: Number(input.parentId),
    mode: input.mode,
    groupId: input.groupId ? Number(input.groupId) : null,
    ownerId: input.ownerId ? Number(input.ownerId) : null,
    title: String(input.title ?? ""),
    description: String(input.description ?? ""),
    answers: input.answers && typeof input.answers === "object" && !Array.isArray(input.answers) ? input.answers : {},
  });
  if (!result.success) return { ok: false, error: result.error.message };
  revalidateLists();
  return { ok: true, data: result.data };
}

// Campos do setor que vai receber o chamado filho (do Zammad), já com os valores herdados do pai.
export async function getChildFormAction(input: GetChildFormInput): Promise<ZammadActionResult<ChildFormData>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await getChildForm({
    parentId: Number(input.parentId),
    mode: input.mode,
    groupId: input.groupId ? Number(input.groupId) : null,
  });
  if (!result.success) return { ok: false, error: result.error.message };
  return { ok: true, data: result.data };
}

// Decisão do solicitante no fluxo da FEM (aprovar, pedir ajustes, rejeitar, não resolvido, reenviar).
export async function customerRespondAction(input: CustomerRespondInput): Promise<ZammadActionResult<{ message: string }>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await customerRespond({ ticketId: Number(input.ticketId), action: input.action, reason: input.reason ?? null });
  if (!result.success) return { ok: false, error: result.error.message };
  revalidateLists();
  return { ok: true, data: { message: result.data.message } };
}

export async function changeTicketStateAction(ticketId: number, action: "close" | "reopen"): Promise<ZammadActionResult<{ closed: boolean }>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await changeTicketState({ ticketId, action });
  if (!result.success) return { ok: false, error: result.error.message };
  revalidateLists();
  return { ok: true, data: result.data };
}

// "Ver como" (só leitura; só admin do Colabora). Ao ligar/desligar, tudo que depende de quem vê é revalidado.
export async function searchViewAsAction(query: string): Promise<ZammadActionResult<ViewAsPerson[]>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await searchViewAsTargets(String(query ?? ""));
  return result.success ? { ok: true, data: result.data } : { ok: false, error: result.error.message };
}

// `mode`: "read" (padrão, só leitura) | "act" ("agir como" — o servidor confere a permissão e o alvo).
export async function startViewAsAction(targetId: string, mode: ViewAsMode = "read"): Promise<ZammadActionResult<ViewAsPerson & { mode: ViewAsMode }>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await startViewAs(String(targetId ?? ""), mode === "act" ? "act" : "read");
  if (!result.success) return { ok: false, error: result.error.message };
  revalidateEverything();
  return { ok: true, data: result.data };
}

// "Ver só com meu papel": null = visão completa de administrador.
export async function setRoleViewAction(role: "manager" | "agent" | null): Promise<ZammadActionResult<null>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await setRoleView(role === "manager" || role === "agent" ? role : null);
  if (!result.success) return { ok: false, error: result.error.message };
  revalidateEverything();
  return { ok: true, data: null };
}

export async function stopViewAsAction(): Promise<ZammadActionResult<null>> {
  await stopViewAs();
  revalidateEverything();
  return { ok: true, data: null };
}

// App do agente: estado, prioridade, assumir/devolver (vão juntos num único envio).
// "Atualizar registros" do painel de tempos do setor (gestor/admin): registra o histórico dos chamados abertos que
// ainda não têm tempo gravado. Revalida só as telas de tempos (as listas não mudam).
export async function syncSectorTimersAction(input: SyncSectorTimersInput): Promise<ZammadActionResult<SyncSectorTimersOutcome>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await syncSectorTimers(input);
  if (!result.success) return { ok: false, error: result.error.message };
  revalidatePath(PORTAL_SURFACE.timers);
  revalidatePath(APP_SURFACE.timers);
  return { ok: true, data: result.data };
}

export async function agentUpdateTicketAction(input: AgentUpdateInput): Promise<ZammadActionResult<AgentUpdateOutcome>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await agentUpdateTicket(input);
  if (!result.success) return { ok: false, error: result.error.message };
  revalidateLists();
  return { ok: true, data: result.data };
}

// Equipe do setor: troca o solicitante de um chamado aberto (o servidor confere setor, estado e a conta escolhida).
export async function changeRequesterAction(ticketId: number, customerId: number): Promise<ZammadActionResult<ChangeRequesterOutcome>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await changeRequester({ ticketId: Number(ticketId), customerId: Number(customerId) });
  if (!result.success) return { ok: false, error: result.error.message };
  revalidateLists();
  return { ok: true, data: result.data };
}

// Transferir o chamado para outro setor (fila do gestor de lá, em Novo). O servidor remonta os campos do destino.
export async function transferSectorAction(input: TransferSectorInput): Promise<ZammadActionResult<TransferSectorOutcome>> {
  if (!(await isPluginActive("colabora"))) return { ok: false, error: DISABLED };
  const result = await transferSector({
    ticketId: Number(input.ticketId),
    groupId: Number(input.groupId),
    reason: String(input.reason ?? ""),
    answers: input.answers && typeof input.answers === "object" && !Array.isArray(input.answers) ? input.answers : {},
  });
  if (!result.success) return { ok: false, error: result.error.message };
  revalidateLists();
  return { ok: true, data: result.data };
}
