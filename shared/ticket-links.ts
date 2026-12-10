import "server-only";
import type { OperationResult } from "@venore/plugin-sdk";
import type { ZammadExpandedTicket } from "../contracts/zammad";
import { failure } from "./results";
import { zammadRequest } from "./zammad-client";

// Vínculos pai/filho do Zammad (GET /links, POST /links/add|remove). O tipo do vínculo é relativo ao chamado
// consultado: na lista do PAI, cada filho vem como `child`; na do filho, o pai vem como `parent`.
//
// Exceção à regra do "em nome da pessoa": vínculos vão em nome da CONTA DA INTEGRAÇÃO (dono do token). O Zammad só
// vincula quem tem Alterar no pai E Ler no filho como agente, e quem pede algo a outro setor normalmente só tem Criar
// lá. Ler também precisa ser pela integração: senão o filho some para quem não vê o setor dele e o pai pode ser
// concluído com filho aberto. Quem chama já conferiu a permissão da pessoa no chamado (loadTicketForViewer /
// resolveChildTarget). A conta da integração precisa ter Ler e Alterar nos setores.
type LinkEntry = { link_type?: string; link_object?: string; link_object_value?: number | string };
type LinksResponse = { links?: LinkEntry[] };

const MAX_LINKED = 20;

// Id do dono do token. Vai no `X-On-Behalf-Of` (e não sem o cabeçalho) para valerem as permissões da CONTA, sem o
// recorte de permissões do próprio token, que pode não ter `ticket.agent`.
async function integrationActor(): Promise<OperationResult<string>> {
  const me = await zammadRequest<{ id: number }>("users/me");
  if (!me.success) return me;
  return { success: true, data: String(me.data.id) };
}

async function listLinks(actor: string, ticketId: number): Promise<LinkEntry[]> {
  const query = new URLSearchParams({ link_object: "Ticket", link_object_value: String(ticketId) });
  const result = await zammadRequest<LinksResponse>(`links?${query.toString()}`, { onBehalfOf: actor });
  if (!result.success || !Array.isArray(result.data?.links)) return [];
  return result.data.links.filter((link) => link.link_object === "Ticket");
}

export type LinkedTickets = { parent: ZammadExpandedTicket | null; children: ZammadExpandedTicket[] };

// Pai e filhos de um chamado, já com os dados (estado, título, responsável). Só chamar depois de conferir que a
// pessoa vê `ticketId` na visão da equipe. Falha = sem vínculos (nunca derruba a tela do chamado).
export async function loadLinkedTickets(ticketId: number): Promise<LinkedTickets> {
  const actor = await integrationActor();
  if (!actor.success) return { parent: null, children: [] };
  const links = await listLinks(actor.data, ticketId);
  const wanted = links
    .filter((link) => link.link_type === "parent" || link.link_type === "child")
    .slice(0, MAX_LINKED)
    .map((link) => ({ type: link.link_type as "parent" | "child", id: Number(link.link_object_value) }))
    .filter((link) => Number.isInteger(link.id) && link.id > 0);
  const loaded = await Promise.all(
    wanted.map(async (link) => {
      const found = await zammadRequest<ZammadExpandedTicket>(`tickets/${link.id}?expand=true`, { onBehalfOf: actor.data });
      return found.success ? { type: link.type, ticket: found.data } : null;
    }),
  );
  const present = loaded.filter((entry): entry is { type: "parent" | "child"; ticket: ZammadExpandedTicket } => entry !== null);
  return {
    parent: present.find((entry) => entry.type === "parent")?.ticket ?? null,
    children: present.filter((entry) => entry.type === "child").map((entry) => entry.ticket),
  };
}

function linkBody(type: "parent" | "child", parentId: number, child: { id: number; number: string }) {
  return {
    link_type: type,
    link_object_target: "Ticket",
    link_object_target_value: parentId,
    link_object_source: "Ticket",
    link_object_source_number: child.number,
    link_object_source_value: child.id,
  };
}

// Vincula `child` como filho de `parentId`. A direção do `link_type` no /links/add não é documentada com
// clareza; por isso, depois de vincular, conferimos na lista do pai e invertemos se o filho tiver entrado como pai.
export async function linkChild(parentId: number, child: { id: number; number: string }): Promise<OperationResult<null>> {
  const actor = await integrationActor();
  if (!actor.success) return actor;
  const added = await zammadRequest("links/add", { method: "POST", onBehalfOf: actor.data, body: linkBody("child", parentId, child) });
  if (!added.success) return added;
  const entry = (await listLinks(actor.data, parentId)).find((link) => Number(link.link_object_value) === child.id);
  if (entry?.link_type === "child") return { success: true, data: null };
  if (entry?.link_type === "parent") {
    await zammadRequest("links/remove", { method: "POST", onBehalfOf: actor.data, body: linkBody("child", parentId, child) });
    const fixed = await zammadRequest("links/add", { method: "POST", onBehalfOf: actor.data, body: linkBody("parent", parentId, child) });
    if (!fixed.success) return fixed;
    return { success: true, data: null };
  }
  return failure("link_missing", "O chamado filho foi criado, mas o vínculo com o pai não apareceu no Zammad.");
}
