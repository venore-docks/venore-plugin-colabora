// "Abrir em nome de outra pessoa": regras PURAS (sem Zammad), testadas em requester-choice.test.ts.
//
// Quem atende um setor (acesso `full`/`change` no Zammad, a mesma regra de quem pode ser responsável) pode abrir um
// chamado DESSE setor com outra pessoa como solicitante — ex.: o técnico diagnosticou o problema conversando com a
// professora e registra o chamado por ela. O chamado nasce com `customer_id` = a pessoa escolhida (ela acompanha,
// conversa e decide no Concluído); a escrita continua indo ao Zammad em nome de quem abriu, e o rodapé da primeira
// mensagem diz quem abriu por quem. Em setor que a pessoa não atende, o chamado é sempre dela mesma.

export type RequesterOption = { id: number; name: string; email: string | null };

export const REQUESTER_SEARCH_MIN = 2;
export const REQUESTER_SEARCH_MAX = 80;
export const REQUESTER_SEARCH_LIMIT = 8;

// O usuário 1 do Zammad é o "sem responsável"/sistema: nunca é solicitante.
const SYSTEM_USER_ID = 1;

// Termo da busca de pessoas → consulta do Zammad (`users/search?query=`). A busca do Zammad é uma query string
// (Elasticsearch): `:`, aspas, parênteses e afins mudariam o sentido (ex.: `role_ids:3`). Ficam só letras, números,
// espaço e os caracteres de e-mail. null = curto demais para buscar.
export function requesterSearchQuery(term: string): string | null {
  const cleaned = term
    .slice(0, REQUESTER_SEARCH_MAX)
    .replace(/[^\p{L}\p{N}@._\- ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length >= REQUESTER_SEARCH_MIN ? cleaned : null;
}

type ZammadUserLike = { id: number; firstname?: string | null; lastname?: string | null; email?: string | null; active?: boolean };

export function personName(user: ZammadUserLike): string {
  const name = [user.firstname, user.lastname].filter(Boolean).join(" ").trim();
  const email = user.email?.trim();
  return name || email || `Pessoa #${user.id}`;
}

// Resultado da busca do Zammad → opções para a tela: só contas ativas, sem o usuário de sistema e sem quem está
// abrindo (para si mesma, basta não escolher ninguém).
export function toRequesterOptions(users: readonly ZammadUserLike[], selfId: number): RequesterOption[] {
  const seen = new Set<number>();
  const options: RequesterOption[] = [];
  for (const user of users) {
    if (!Number.isInteger(user.id) || user.id <= SYSTEM_USER_ID || user.id === selfId || user.active === false || seen.has(user.id)) continue;
    seen.add(user.id);
    options.push({ id: user.id, name: personName(user), email: user.email?.trim().toLowerCase() || null });
  }
  return options.slice(0, REQUESTER_SEARCH_LIMIT);
}

export type CustomerDecision =
  | { ok: true; customerId: number; onBehalf: boolean }
  | { ok: false; code: "requester_not_allowed" | "invalid_requester"; message: string };

// Quem fica como solicitante. Sem escolha (ou escolhendo a si mesma) = quem abre. Outra pessoa só em setor que quem
// abre atende (`allowedGroupIds`, recalculado no servidor — o navegador não decide).
export function decideCustomer(input: { selfId: number; chosenId: number | null | undefined; groupId: number; allowedGroupIds: readonly number[] }): CustomerDecision {
  const { selfId, chosenId, groupId, allowedGroupIds } = input;
  if (chosenId === null || chosenId === undefined || chosenId === selfId) return { ok: true, customerId: selfId, onBehalf: false };
  if (!Number.isInteger(chosenId) || chosenId <= SYSTEM_USER_ID) return { ok: false, code: "invalid_requester", message: "Pessoa solicitante inválida. Escolha de novo." };
  if (!allowedGroupIds.includes(groupId)) {
    return { ok: false, code: "requester_not_allowed", message: "Só a equipe do setor pode abrir chamado dele em nome de outra pessoa." };
  }
  return { ok: true, customerId: chosenId, onBehalf: true };
}

// Rodapé da primeira mensagem. Fica no Zammad e na conversa: a pessoa solicitante vê quem registrou o pedido por ela.
export function openedByFooter(siteName: string, openedBy: string | null, onBehalfOf: string | null): string {
  if (!onBehalfOf) return `Aberto pelo ${siteName}.`;
  return `Aberto pelo ${siteName} por ${openedBy || "alguém da equipe"}, em nome de ${onBehalfOf}.`;
}

// Quem escreveu a mensagem. No Zammad, o artigo de um chamado aberto em nome de outra pessoa tem `created_by_id` = quem
// registrou (auditoria) e `origin_by_id` = a pessoa solicitante, que é a AUTORA do pedido (é dela o `from`). Toda decisão
// "de quem é a mensagem" (rótulo, avatar, citação, aviso) usa isto; sem `origin_by_id` vale o `created_by_id` de sempre.
export function articleAuthorId(article: { created_by_id: number; origin_by_id?: number | null }): number {
  return article.origin_by_id ?? article.created_by_id;
}

// ---- Alterar o solicitante de um chamado que já existe -------------------------------------------------------------------
//
// Quem atende o setor do chamado (mesma regra de abrir em nome de outra pessoa) troca o solicitante enquanto o chamado não
// está Finalizado. Vale também para quem abriu o chamado para si e, por isso, o vê como solicitante (`viewerMode`).

export type RequesterChangeInput = {
  /** Papel no chamado (`viewerMode`); null = a pessoa nem enxerga o chamado. */
  mode: "agent" | "customer" | null;
  ticketGroupId: number;
  managedGroupIds: readonly number[];
  closed: boolean;
};

// null = pode alterar; senão, o motivo para a tela e para o servidor.
export function requesterChangeBlock(input: RequesterChangeInput): string | null {
  if (!input.mode) return "Chamado não encontrado.";
  if (!input.managedGroupIds.includes(input.ticketGroupId)) return "Só a equipe do setor do chamado altera o solicitante.";
  if (input.closed) return "Chamado finalizado não muda de solicitante.";
  return null;
}

export type RequesterChangeDecision = { ok: true } | { ok: false; code: "invalid_requester" | "same_requester"; message: string };

export function decideRequesterChange(input: { currentId: number; chosenId: number }): RequesterChangeDecision {
  const { currentId, chosenId } = input;
  if (!Number.isInteger(chosenId) || chosenId <= SYSTEM_USER_ID) return { ok: false, code: "invalid_requester", message: "Pessoa solicitante inválida. Escolha de novo." };
  if (chosenId === currentId) return { ok: false, code: "same_requester", message: "Essa pessoa já é quem solicita este chamado." };
  return { ok: true };
}
