// Busca de chamados por número, título e pessoa (v1.37.0). Puro: o servidor monta os candidatos (só o que a pessoa
// pode abrir) e estas regras decidem quem bate e em que ordem. Sem acento nem caixa; várias palavras = todas precisam bater.

export type FindQuery = {
  /** O que a pessoa digitou, sem espaços nas pontas. */
  raw: string;
  /** Sequência de dígitos (com ou sem `#`): busca pelo número do chamado. null = busca por texto. */
  digits: string | null;
  /** Palavras normalizadas (sem acento, minúsculas). */
  words: string[];
};

export type FindCandidate = {
  number: string;
  title: string;
  group: string;
  /** Só vem para quem enxerga outras pessoas (equipe); null para o solicitante olhando os próprios chamados. */
  requesterName: string | null;
  ownerName: string | null;
  updatedAt: string;
};

export const FIND_MIN_DIGITS = 2;
export const FIND_MAX_LENGTH = 80;
export const FIND_LIMIT = 15;

export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export function parseFindQuery(input: string): FindQuery {
  const raw = String(input ?? "").trim().slice(0, FIND_MAX_LENGTH);
  const digits = /^#?\s*(\d+)$/.exec(raw);
  if (digits && digits[1].length >= FIND_MIN_DIGITS) return { raw, digits: digits[1], words: [] };
  const words = normalizeText(raw.replace(/^#/, ""))
    .split(/\s+/)
    .filter(Boolean);
  return { raw, digits: null, words };
}

/** Vazio ou curto demais para valer uma busca (um dígito sozinho não diz nada). */
export function isSearchable(query: FindQuery): boolean {
  return query.digits !== null || query.words.some((word) => word.length >= 2) || (query.words.length > 0 && query.raw.length >= 2);
}

/** Pontuação: 0 = não bate. Número exato 100, começo do número 60, pedaço do número 30; texto 10 (+5 se bate no título). */
export function scoreCandidate(candidate: FindCandidate, query: FindQuery): number {
  if (query.digits) {
    if (candidate.number === query.digits) return 100;
    if (candidate.number.startsWith(query.digits)) return 60;
    if (candidate.number.includes(query.digits)) return 30;
    return 0;
  }
  if (query.words.length === 0) return 0;
  const title = normalizeText(candidate.title);
  const haystack = [title, normalizeText(candidate.group), normalizeText(candidate.requesterName ?? ""), normalizeText(candidate.ownerName ?? "")].join(" ");
  if (!query.words.every((word) => haystack.includes(word))) return 0;
  return query.words.every((word) => title.includes(word)) ? 15 : 10;
}

/** Os que batem, melhor pontuação primeiro e, empatando, o mais recente. */
export function rankCandidates<T extends FindCandidate>(candidates: readonly T[], query: FindQuery, limit: number = FIND_LIMIT): T[] {
  return candidates
    .map((candidate) => ({ candidate, score: scoreCandidate(candidate, query) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || new Date(b.candidate.updatedAt).getTime() - new Date(a.candidate.updatedAt).getTime())
    .slice(0, limit)
    .map((item) => item.candidate);
}

export type TextPart = { text: string; match: boolean };

/**
 * Parte o texto em trechos para destacar o que bateu com a busca (sem acento e sem caixa, mas devolvendo o texto
 * ORIGINAL). `terms` já normalizados (as `words` da busca, ou os dígitos do número).
 */
export function highlightParts(text: string, terms: readonly string[]): TextPart[] {
  const wanted = terms.filter(Boolean);
  if (wanted.length === 0 || !text) return [{ text, match: false }];
  // Texto normalizado + de qual letra do original cada posição veio (acento some, o tamanho muda).
  let normalized = "";
  const origin: number[] = [];
  Array.from(text).forEach((char, index) => {
    const piece = normalizeText(char);
    for (let i = 0; i < piece.length; i += 1) origin.push(index);
    normalized += piece;
  });
  const flags = new Array<boolean>(Array.from(text).length).fill(false);
  for (const term of wanted) {
    let from = 0;
    for (;;) {
      const at = normalized.indexOf(term, from);
      if (at === -1) break;
      for (let i = at; i < at + term.length; i += 1) flags[origin[i]] = true;
      from = at + Math.max(term.length, 1);
    }
  }
  const parts: TextPart[] = [];
  Array.from(text).forEach((char, index) => {
    const last = parts[parts.length - 1];
    if (last && last.match === flags[index]) last.text += char;
    else parts.push({ text: char, match: flags[index] });
  });
  return parts;
}
