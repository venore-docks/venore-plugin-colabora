import { z } from "zod";

// Chamados de TESTE (v1.22.0): o critério único de todas as estatísticas (Início do gestor, Tempos do setor e o que
// pede registro de histórico). Puro: testado em test-tickets.test.ts. Nada é gravado no banco: a classificação é feita a
// cada leitura, a partir das regras do setting `colabora.test-rules` (editadas em /admin/colabora/testes). Mudou a
// regra, as contas mudam na próxima leitura.
//
// Um chamado é de teste quando (a primeira regra que valer):
//   1. o número está em "tratar como real"          → NÃO é teste (exceção manual, vence todas)
//   2. o número está em "tratar como teste"         → é teste
//   3. o setor (grupo do Zammad) é um setor de teste → é teste
//   4. tem uma das tags de teste                     → é teste
//   5. o título começa com "TESTE" (se ligado)       → é teste (mesmo padrão do gatilho 25 do Zammad)
//
// Não confundir com a guarda do "Agir como" (shared/act-as.ts): ela continua exigindo a tag `teste`, lida sem cache, e
// não usa estas regras (é uma trava de escrita, não de estatística).

// Mesmo padrão do gatilho 25 do Zammad: `(?i)^\s*[\[(]?\s*teste`. "TESTE …", "[Teste] …", "(teste) …".
export const TEST_TITLE_PATTERN = /^\s*[[(]?\s*teste/i;

export type TestRules = {
  // Setores (grupos do Zammad) só de teste.
  groupIds: number[];
  // Tags que marcam teste (comparadas sem caixa e sem espaços nas pontas).
  tags: string[];
  // Título começando com "TESTE" marca teste.
  titlePrefix: boolean;
  // Exceções por número do chamado (o que aparece na tela, ex.: "37171").
  testNumbers: string[];
  realNumbers: string[];
  // Ligado: os chamados de teste ENTRAM nas contas (para conferir o painel com dados de teste).
  includeInStats: boolean;
};

export const DEFAULT_TEST_RULES: TestRules = {
  groupIds: [],
  tags: ["teste"],
  titlePrefix: true,
  testNumbers: [],
  realNumbers: [],
  includeInStats: false,
};

const MAX_ITEMS = 500;

// Número do chamado: só dígitos ("#37171" e " 37171 " viram "37171").
export function normalizeTicketNumber(value: string): string | null {
  const digits = value.replace(/^\s*#?\s*/, "").trim();
  return /^\d{1,12}$/.test(digits) ? digits : null;
}

const numberList = z
  .array(z.string())
  .max(MAX_ITEMS)
  .transform((list) => [...new Set(list.flatMap((value) => normalizeTicketNumber(value) ?? []))]);

const tagList = z
  .array(z.string().max(80))
  .max(50)
  .transform((list) => [...new Set(list.map((tag) => tag.trim().toLowerCase()).filter(Boolean))]);

export const testRulesSchema = z.object({
  groupIds: z.array(z.number().int().positive()).max(MAX_ITEMS).transform((list) => [...new Set(list)]),
  tags: tagList,
  titlePrefix: z.boolean(),
  testNumbers: numberList,
  realNumbers: numberList,
  includeInStats: z.boolean(),
});

// Setting ausente ou corrompido = o padrão (nunca derruba a tela). Campo faltando (setting de versão anterior) = o padrão
// daquele campo.
export function parseTestRules(value: unknown): TestRules {
  if (!value || typeof value !== "object") return DEFAULT_TEST_RULES;
  const parsed = testRulesSchema.safeParse({ ...DEFAULT_TEST_RULES, ...(value as Record<string, unknown>) });
  return parsed.success ? parsed.data : DEFAULT_TEST_RULES;
}

// Lista digitada pelo admin (vírgula, ponto e vírgula, espaço ou quebra de linha) → itens.
export function splitList(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export type TestCandidate = { id: number; number: string | number; title?: string | null; group_id: number };

// `taggedIds`: os chamados com alguma das tags de teste (a busca do Zammad não traz as tags de cada chamado; ver
// shared/ticket-search.ts).
export function isTestTicket(ticket: TestCandidate, rules: TestRules, taggedIds: ReadonlySet<number>): boolean {
  const number = String(ticket.number);
  if (rules.realNumbers.includes(number)) return false;
  if (rules.testNumbers.includes(number)) return true;
  if (rules.groupIds.includes(ticket.group_id)) return true;
  if (taggedIds.has(ticket.id)) return true;
  return rules.titlePrefix && TEST_TITLE_PATTERN.test(ticket.title ?? "");
}

// Os ids que ficam FORA das contas. Com "incluir chamados de teste" ligado, nenhum.
export function testTicketIds(tickets: readonly TestCandidate[], rules: TestRules, taggedIds: ReadonlySet<number>): Set<number> {
  if (rules.includeInStats) return new Set();
  return new Set(tickets.filter((ticket) => isTestTicket(ticket, rules, taggedIds)).map((ticket) => ticket.id));
}

// Setores de teste não aparecem como linha em tela nenhuma de estatística (ex.: "Teste de chamados"), a não ser que
// "incluir chamados de teste" esteja ligado. É a regra `groupIds` do setting: o que o admin marcou lá.
export function withoutTestGroups<Group extends { id: number }>(groups: readonly Group[], rules: TestRules): Group[] {
  return rules.includeInStats ? [...groups] : groups.filter((group) => !rules.groupIds.includes(group.id));
}

// Intervalos do banco que entram nas contas: só de chamados que a pessoa ENXERGA agora no Zammad (a leitura da equipe)
// e que não são de teste. O banco guarda o setor que valia quando o intervalo foi gravado; um chamado que saiu do alcance
// da pessoa (ex.: movido para um setor de teste sem vínculo com ela) deixa de ser atualizado e o intervalo aberto
// seguiria contando até agora. Filtrar pelo que ela vê corta esses registros órfãos sem apagar nada.
export function countableRows<Row extends { ticketId: number }>(rows: readonly Row[], visibleIds: ReadonlySet<number>, testIds: ReadonlySet<number>): Row[] {
  return rows.filter((row) => visibleIds.has(row.ticketId) && !testIds.has(row.ticketId));
}
