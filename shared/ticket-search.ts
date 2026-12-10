import "server-only";
import type { OperationResult } from "@venore/plugin-sdk";
import type { ZammadExpandedTicket } from "../contracts/zammad";
import { ACT_AS_TEST_TAG } from "./act-as";
import type { Requester } from "./requester";
import { recallTicketId } from "./ticket-number-registry";
import { describeState } from "./ticket-state";
import { zammadRequest } from "./zammad-client";

const LIMIT = 100;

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
  const results = await Promise.all(
    tags.map((tag) => {
      const query = new URLSearchParams({ query: `tags:${tag}`, limit: String(TEST_LIMIT), expand: "true" });
      return zammadRequest<ZammadExpandedTicket[]>(`tickets/search?${query.toString()}`, { onBehalfOf: requester.email });
    }),
  );
  const ids = new Set<number>();
  for (const result of results) {
    if (!result.success) return result;
    if (Array.isArray(result.data)) for (const ticket of result.data) ids.add(ticket.id);
  }
  return { success: true, data: [...ids] };
}

// Todos os chamados de um responsável (abertos e encerrados), os 100 mais recentes. A fila do gestor usa para
// achar os "Não autorizado" (fechados), que esperam o solicitante reenviar.
export async function searchTicketsByOwner(requester: Requester, ownerId: number): Promise<OperationResult<ZammadExpandedTicket[]>> {
  const query = new URLSearchParams({
    query: `owner_id:${ownerId}`,
    limit: String(LIMIT),
    expand: "true",
    sort_by: "updated_at",
    order_by: "desc",
  });
  const result = await zammadRequest<ZammadExpandedTicket[]>(`tickets/search?${query.toString()}`, { onBehalfOf: requester.email });
  if (!result.success) return result;
  return { success: true, data: Array.isArray(result.data) ? result.data : [] };
}

// Chamados de UM setor (abertos e encerrados), os mais recentes, em até `pages` páginas de 100. Para o relatório do
// Diretor Geral, que lê todos os setores em paralelo. `truncated` = o setor tem mais do que veio (a tela avisa).
export async function searchTicketsByGroup(requester: Requester, groupId: number, pages = 3): Promise<OperationResult<{ tickets: ZammadExpandedTicket[]; truncated: boolean }>> {
  const tickets: ZammadExpandedTicket[] = [];
  for (let page = 1; page <= pages; page += 1) {
    const query = new URLSearchParams({ query: `group_id:${groupId}`, limit: String(LIMIT), page: String(page), expand: "true", sort_by: "updated_at", order_by: "desc" });
    const result = await zammadRequest<ZammadExpandedTicket[]>(`tickets/search?${query.toString()}`, { onBehalfOf: requester.email });
    if (!result.success) return result;
    const batch = Array.isArray(result.data) ? result.data : [];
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
  const query = new URLSearchParams({ query: `number:${number}`, limit: "5" });
  const result = await zammadRequest<ZammadExpandedTicket[]>(`tickets/search?${query.toString()}&expand=true`, { onBehalfOf: requester.email });
  if (!result.success) return result;
  const found = Array.isArray(result.data) ? result.data.find((ticket) => String(ticket.number) === number) : undefined;
  const id = found?.id ?? (await recallTicketId(number));
  if (!id) return { success: false, error: { code: "ticket_not_found", message: "Chamado não encontrado." } };
  return { success: true, data: id };
}
