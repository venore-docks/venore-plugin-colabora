import "server-only";
import type { OperationResult } from "@venore/plugin-sdk";
import type { ZammadExpandedTicket } from "../contracts/zammad";
import { ACT_AS_TEST_TAG } from "./act-as";
import type { Requester } from "./requester";
import { loadTicketNames } from "./ticket-catalog";
import { nameTickets, plainTicketsOf, ticketIdsOf } from "./ticket-names";
import { recallTicketId } from "./ticket-number-registry";
import { describeState } from "./ticket-state";
import { zammadRequest } from "./zammad-client";

const LIMIT = 100;

// Toda busca de chamados passa por aqui. Vai SEM `expand` (o Zammad leva ~3x menos, e muito menos com várias buscas
// juntas: shared/ticket-names.ts) e os nomes de estado, setor e prioridade vêm dos catálogos em memória.
// Rede de segurança: se a resposta não tem o formato esperado, ou algum id não está no catálogo, a MESMA busca é
// refeita com `expand`, como era antes — o resultado é sempre o que o Zammad diz. `COLABORA_SEARCH_EXPAND=1` volta ao
// comportamento antigo sem mexer no código.
const ALWAYS_EXPAND = process.env.COLABORA_SEARCH_EXPAND === "1";
let warnedFallback = false;

function searchPath(params: Record<string, string>, expand: boolean): string {
  return `tickets/search?${new URLSearchParams(expand ? { ...params, expand: "true" } : params).toString()}`;
}

async function searchExpanded(requester: Requester, params: Record<string, string>): Promise<OperationResult<ZammadExpandedTicket[]>> {
  const result = await zammadRequest<ZammadExpandedTicket[]>(searchPath(params, true), { onBehalfOf: requester.email });
  if (!result.success) return result;
  return { success: true, data: Array.isArray(result.data) ? result.data : [] };
}

function warnFallback(reason: string): void {
  if (warnedFallback) return;
  warnedFallback = true;
  console.warn(`[colabora] busca sem expand indisponivel (${reason}); usando expand`);
}

// `params` = os da busca do Zammad (`query`, `limit`, `sort_by`…), sem `expand`. Em nome da pessoa que pergunta.
export async function searchTickets(requester: Requester, params: Record<string, string>): Promise<OperationResult<ZammadExpandedTicket[]>> {
  if (ALWAYS_EXPAND) return searchExpanded(requester, params);
  const [result, names] = await Promise.all([zammadRequest<unknown>(searchPath(params, false), { onBehalfOf: requester.email }), loadTicketNames()]);
  if (!result.success) return result;
  const tickets = names ? nameTickets(result.data, names) : null;
  if (tickets) return { success: true, data: tickets };
  warnFallback(names ? "formato ou id fora do catalogo" : "catalogos nao carregaram");
  return searchExpanded(requester, params);
}

// Chamados ABERTOS (não encerrados) de um responsável, do mais recente ao mais antigo. Em nome da pessoa
// que pergunta: o Zammad só devolve o que os grupos dela permitem. `ownerId` 1 = sem responsável (fila).
export async function searchOpenTicketsByOwner(requester: Requester, ownerId: number): Promise<OperationResult<ZammadExpandedTicket[]>> {
  const found = await searchTicketsByOwner(requester, ownerId);
  if (!found.success) return found;
  return { success: true, data: found.data.filter((ticket) => !describeState(ticket.state ?? "").closed) };
}

// Ids dos chamados com uma das tags de TESTE (padrão: `teste`, a mesma do "Agir como"), uma busca por tag: a busca do
// Zammad não traz as tags de cada chamado e ler uma a uma custaria uma chamada por chamado. É só UMA das regras de
// "chamado de teste" (shared/test-tickets.ts). A sintaxe `campo:valor` é a mesma de `owner_id:` (busca indexada).
// Em nome da pessoa: só volta o que ela enxerga — o que ela não enxerga também não entra nas contas dela.
const TEST_LIMIT = 200;
export async function searchTestTicketIds(requester: Requester, tags: readonly string[] = [ACT_AS_TEST_TAG]): Promise<OperationResult<number[]>> {
  // Só os ids interessam: sem `expand` e sem catálogo de nomes.
  const results = await Promise.all(tags.map((tag) => searchTicketIds(requester, { query: `tags:${tag}`, limit: String(TEST_LIMIT) })));
  const ids = new Set<number>();
  for (const result of results) {
    if (!result.success) return result;
    for (const id of result.data) ids.add(id);
  }
  return { success: true, data: [...ids] };
}

async function searchTicketIds(requester: Requester, params: Record<string, string>): Promise<OperationResult<number[]>> {
  if (!ALWAYS_EXPAND) {
    const result = await zammadRequest<unknown>(searchPath(params, false), { onBehalfOf: requester.email });
    if (!result.success) return result;
    const ids = ticketIdsOf(result.data);
    if (ids) return { success: true, data: ids };
    warnFallback("formato inesperado");
  }
  const expanded = await searchExpanded(requester, params);
  return expanded.success ? { success: true, data: expanded.data.map((ticket) => ticket.id) } : expanded;
}

// Todos os chamados de um responsável (abertos e encerrados), os 100 mais recentes. A fila do gestor usa para
// achar os "Não autorizado" (fechados), que esperam o solicitante reenviar.
export async function searchTicketsByOwner(requester: Requester, ownerId: number): Promise<OperationResult<ZammadExpandedTicket[]>> {
  return searchTickets(requester, { query: `owner_id:${ownerId}`, limit: String(LIMIT), sort_by: "updated_at", order_by: "desc" });
}

// Chamados de UM setor (abertos e encerrados), os mais recentes, em até `pages` páginas de 100. Para o relatório do
// Diretor Geral, que lê todos os setores em paralelo. `truncated` = o setor tem mais do que veio (a tela avisa).
export async function searchTicketsByGroup(requester: Requester, groupId: number, pages = 3): Promise<OperationResult<{ tickets: ZammadExpandedTicket[]; truncated: boolean }>> {
  const tickets: ZammadExpandedTicket[] = [];
  for (let page = 1; page <= pages; page += 1) {
    const result = await searchTickets(requester, { query: `group_id:${groupId}`, limit: String(LIMIT), page: String(page), sort_by: "updated_at", order_by: "desc" });
    if (!result.success) return result;
    const batch = result.data;
    tickets.push(...batch);
    if (batch.length < LIMIT) return { success: true, data: { tickets, truncated: false } };
  }
  return { success: true, data: { tickets, truncated: true } };
}

// Id interno do chamado a partir do NÚMERO (o #37117 que a pessoa vê e que vai na URL). Em nome de quem pergunta: o
// Zammad só devolve o que os grupos dela permitem, então chamado alheio dá "não encontrado" como um que não existe.
// O número é comparado por igualdade exata (a busca é por texto e poderia trazer parecidos).
// Chamado recém-criado ainda não está no índice da busca: aí vale o registro do portal (o acesso é conferido na leitura
// por id, com a mesma resposta "não encontrado" para quem não pode ver).
export async function findTicketIdByNumber(requester: Requester, ticketNumber: string): Promise<OperationResult<number>> {
  const number = ticketNumber.trim();
  if (!/^\d{1,18}$/.test(number)) return { success: false, error: { code: "ticket_not_found", message: "Chamado não encontrado." } };
  // Só número e id interessam: sem `expand` (os dois formatos de resposta servem: shared/ticket-names.ts).
  const result = await zammadRequest<unknown>(searchPath({ query: `number:${number}`, limit: "5" }, false), { onBehalfOf: requester.email });
  if (!result.success) return result;
  const found = (plainTicketsOf(result.data) ?? []).find((ticket) => String(ticket.number) === number);
  const id = (Number.isInteger(found?.id) ? (found?.id as number) : undefined) ?? (await recallTicketId(number));
  if (!id) return { success: false, error: { code: "ticket_not_found", message: "Chamado não encontrado." } };
  return { success: true, data: id };
}
