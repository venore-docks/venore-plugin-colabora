import { managedGroupsFor } from "../../shared/directory";
import type { Requester } from "../../shared/requester";
import { REQUESTER_SEARCH_LIMIT, requesterSearchQuery, toRequesterOptions } from "../../shared/requester-choice";
import { failure } from "../../shared/results";
import { zammadRequest } from "../../shared/zammad-client";
import type { SearchRequestersResult } from "./types";

type ZammadUserRaw = { id: number; firstname?: string | null; lastname?: string | null; email?: string | null; active?: boolean };

// Busca de pessoas para "Abrir em nome de outra pessoa": contas do Zammad (nome ou e-mail), lidas com o token da
// integração (um agente pode não ter permissão de listar usuários). Só para quem atende algum setor: é a mesma
// condição de poder usar a escolha (shared/requester-choice.ts).
export async function searchRequesters(requester: Requester, term: string): Promise<SearchRequestersResult> {
  const query = requesterSearchQuery(term);
  if (!query) return { success: true, data: [] };
  const groups = await managedGroupsFor(requester);
  if (groups.length === 0) return failure("forbidden", "Só a equipe de um setor pode abrir chamado em nome de outra pessoa.");
  // Pede alguns a mais: o próprio, inativos e o usuário de sistema saem depois.
  const found = await zammadRequest<ZammadUserRaw[]>(`users/search?query=${encodeURIComponent(query)}&limit=${REQUESTER_SEARCH_LIMIT + 4}`);
  if (!found.success) return found;
  return { success: true, data: toRequesterOptions(Array.isArray(found.data) ? found.data : [], requester.zammadUser.id) };
}
