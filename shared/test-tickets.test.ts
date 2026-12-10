import { describe, expect, it } from "vitest";
import { DEFAULT_TEST_RULES, countableRows, isTestTicket, normalizeTicketNumber, parseTestRules, splitList, testTicketIds, withoutTestGroups, type TestRules } from "./test-tickets";

const rules = (patch: Partial<TestRules> = {}): TestRules => ({ ...DEFAULT_TEST_RULES, ...patch });
const ticket = (patch: Partial<{ id: number; number: string; title: string; group_id: number }> = {}) => ({
  id: 1,
  number: "37170",
  title: "Aquisição de Notebooks",
  group_id: 5,
  ...patch,
});
const none = new Set<number>();

describe("isTestTicket", () => {
  it("chamado real comum não é teste", () => {
    expect(isTestTicket(ticket(), rules(), none)).toBe(false);
  });

  it("título com o padrão do gatilho 25 é teste (com o prefixo ligado)", () => {
    for (const title of ["TESTE Planner - integracao", "  teste x", "[Teste] algo", "( TESTE ) algo"]) {
      expect(isTestTicket(ticket({ title }), rules(), none), title).toBe(true);
      expect(isTestTicket(ticket({ title }), rules({ titlePrefix: false }), none), title).toBe(false);
    }
    expect(isTestTicket(ticket({ title: "Impressora em teste" }), rules(), none)).toBe(false);
  });

  it("tag, setor e 'tratar como teste' marcam teste sem depender do título", () => {
    expect(isTestTicket(ticket({ id: 7 }), rules(), new Set([7]))).toBe(true);
    expect(isTestTicket(ticket({ group_id: 23 }), rules({ groupIds: [23] }), none)).toBe(true);
    expect(isTestTicket(ticket(), rules({ testNumbers: ["37170"] }), none)).toBe(true);
  });

  it("'tratar como real' vence todas as regras", () => {
    const all = rules({ groupIds: [23], testNumbers: ["37170"], realNumbers: ["37170"] });
    expect(isTestTicket(ticket({ id: 7, group_id: 23, title: "TESTE" }), all, new Set([7]))).toBe(false);
  });

  it("número numérico (vindo do Zammad) também casa com a exceção", () => {
    expect(isTestTicket({ id: 1, number: 37171, title: "x", group_id: 5 }, rules({ testNumbers: ["37171"] }), none)).toBe(true);
  });
});

describe("testTicketIds", () => {
  const tickets = [ticket({ id: 1 }), ticket({ id: 2, number: "37171", title: "TESTE Planner" })];

  it("os de teste ficam fora", () => {
    expect([...testTicketIds(tickets, rules(), none)]).toEqual([2]);
  });

  it("'incluir chamados de teste' ligado: nenhum fica fora", () => {
    expect(testTicketIds(tickets, rules({ includeInStats: true }), none).size).toBe(0);
  });
});

describe("countableRows", () => {
  it("só intervalos de chamados visíveis e que não são de teste (órfãos do banco ficam fora)", () => {
    const rows = [{ ticketId: 1 }, { ticketId: 2 }, { ticketId: 99 }];
    expect(countableRows(rows, new Set([1, 2]), new Set([2]))).toEqual([{ ticketId: 1 }]);
  });
});

describe("parseTestRules", () => {
  it("setting ausente ou corrompido = o padrão", () => {
    expect(parseTestRules(null)).toEqual(DEFAULT_TEST_RULES);
    expect(parseTestRules({ groupIds: "x" })).toEqual(DEFAULT_TEST_RULES);
  });

  it("campos faltando ganham o padrão; listas são normalizadas", () => {
    const parsed = parseTestRules({ groupIds: [23, 23], tags: [" Teste ", ""], testNumbers: ["#37171", "abc", "37171"] });
    expect(parsed).toEqual({ ...DEFAULT_TEST_RULES, groupIds: [23], tags: ["teste"], testNumbers: ["37171"] });
  });
});

describe("listas digitadas", () => {
  it("separa por vírgula, ponto e vírgula, espaço e linha", () => {
    expect(splitList("37170, 37171;\n 37172  ")).toEqual(["37170", "37171", "37172"]);
  });

  it("número do chamado aceita # e espaços", () => {
    expect(normalizeTicketNumber(" #37171 ")).toBe("37171");
    expect(normalizeTicketNumber("37a")).toBeNull();
  });
});

describe("withoutTestGroups", () => {
  const groups = [{ id: 1, name: "TI" }, { id: 9, name: "Teste de chamados" }];
  it("tira os setores marcados como teste", () => {
    expect(withoutTestGroups(groups, { ...DEFAULT_TEST_RULES, groupIds: [9] }).map((group) => group.id)).toEqual([1]);
  });
  it("com 'incluir chamados de teste' ligado, mantém todos", () => {
    expect(withoutTestGroups(groups, { ...DEFAULT_TEST_RULES, groupIds: [9], includeInStats: true })).toHaveLength(2);
  });
  it("sem regra, não tira nenhum", () => {
    expect(withoutTestGroups(groups, DEFAULT_TEST_RULES)).toHaveLength(2);
  });
});
