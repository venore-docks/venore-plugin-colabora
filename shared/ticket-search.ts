import "server-only";
import type { OperationResult } from "@venore/plugin-sdk";
import type { ZammadExpandedTicket } from "../contracts/zammad";
import { ACT_AS_TEST_TAG } from "./act-as";
import type { Requester } from "./requester";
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

// Ids dos chamados de TESTE (tag `teste`, a mesma do "Agir como"), numa busca só: a busca do Zammad não traz as tags de
// cada chamado e ler uma a uma custaria uma chamada por chamado. Ficam fora das estatísticas (Início do gestor, Tempos
// do setor), não das listas. A sintaxe `campo:valor` é a mesma de `owner_id:` (busca indexada do Zammad).
const TEST_LIMIT = 200;
export async function searchTestTicketIds(requester: Requester): Promise<OperationResult<number[]>> {
  const query = new URLSearchParams({ query: `tags:${ACT_AS_TEST_TAG}`, limit: String(TEST_LIMIT), expand: "true" });
  const result = await zammadRequest<ZammadExpandedTicket[]>(`tickets/search?${query.toString()}`, { onBehalfOf: requester.email });
  if (!result.success) return result;
  return { success: true, data: Array.isArray(result.data) ? result.data.map((ticket) => ticket.id) : [] };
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
