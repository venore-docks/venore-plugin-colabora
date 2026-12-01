import { describe, expect, it } from "vitest";
import { articleAuthorId, decideCustomer, decideRequesterChange, openedByFooter, requesterChangeBlock, requesterSearchQuery, toRequesterOptions } from "./requester-choice";

describe("abrir em nome de outra pessoa", () => {
  it("sem escolha, ou escolhendo a si mesma, o chamado é de quem abre (em qualquer setor)", () => {
    expect(decideCustomer({ selfId: 10, chosenId: null, groupId: 5, allowedGroupIds: [] })).toEqual({ ok: true, customerId: 10, onBehalf: false });
    expect(decideCustomer({ selfId: 10, chosenId: undefined, groupId: 5, allowedGroupIds: [] })).toEqual({ ok: true, customerId: 10, onBehalf: false });
    expect(decideCustomer({ selfId: 10, chosenId: 10, groupId: 5, allowedGroupIds: [] })).toEqual({ ok: true, customerId: 10, onBehalf: false });
  });

  it("outra pessoa só em setor que quem abre atende", () => {
    expect(decideCustomer({ selfId: 10, chosenId: 42, groupId: 5, allowedGroupIds: [5, 6] })).toEqual({ ok: true, customerId: 42, onBehalf: true });
    expect(decideCustomer({ selfId: 10, chosenId: 42, groupId: 7, allowedGroupIds: [5, 6] })).toMatchObject({ ok: false, code: "requester_not_allowed" });
    expect(decideCustomer({ selfId: 10, chosenId: 42, groupId: 7, allowedGroupIds: [] })).toMatchObject({ ok: false, code: "requester_not_allowed" });
  });

  it("recusa o usuário de sistema e ids que não são inteiros", () => {
    expect(decideCustomer({ selfId: 10, chosenId: 1, groupId: 5, allowedGroupIds: [5] })).toMatchObject({ ok: false, code: "invalid_requester" });
    expect(decideCustomer({ selfId: 10, chosenId: Number.NaN, groupId: 5, allowedGroupIds: [5] })).toMatchObject({ ok: false, code: "invalid_requester" });
    expect(decideCustomer({ selfId: 10, chosenId: 4.5, groupId: 5, allowedGroupIds: [5] })).toMatchObject({ ok: false, code: "invalid_requester" });
  });

  it("a busca não deixa passar sintaxe da query do Zammad", () => {
    expect(requesterSearchQuery("m")).toBeNull();
    expect(requesterSearchQuery("  ")).toBeNull();
    expect(requesterSearchQuery("Maria")).toBe("Maria");
    expect(requesterSearchQuery("role_ids:3")).toBe("role_ids 3");
    expect(requesterSearchQuery('"Ana" (OR) *')).toBe("Ana OR");
    expect(requesterSearchQuery("joão.silva@fem.org")).toBe("joão.silva@fem.org");
    expect(requesterSearchQuery("x".repeat(200))).toHaveLength(80);
  });

  it("opções: só contas ativas, sem sistema, sem quem abre, sem repetir", () => {
    const options = toRequesterOptions(
      [
        { id: 1, firstname: "Sistema" },
        { id: 10, firstname: "Eu", email: "eu@fem.org" },
        { id: 42, firstname: "Maria", lastname: "Souza", email: " Maria@FEM.org ", active: true },
        { id: 42, firstname: "Maria", lastname: "Souza" },
        { id: 43, firstname: "Inativa", active: false },
        { id: 44, email: "sem.nome@fem.org" },
      ],
      10,
    );
    expect(options).toEqual([
      { id: 42, name: "Maria Souza", email: "maria@fem.org" },
      { id: 44, name: "sem.nome@fem.org", email: "sem.nome@fem.org" },
    ]);
  });

  it("rodapé diz quem abriu por quem", () => {
    expect(openedByFooter("Venore", "Ana", null)).toBe("Aberto pelo Venore.");
    expect(openedByFooter("Venore", "Ana Lima", "Maria Souza")).toBe("Aberto pelo Venore por Ana Lima, em nome de Maria Souza.");
    expect(openedByFooter("Venore", null, "Maria Souza")).toBe("Aberto pelo Venore por alguém da equipe, em nome de Maria Souza.");
  });
});

describe("autor da mensagem", () => {
  it("origin_by_id (a pessoa em nome de quem se abriu) vale sobre created_by_id; sem ele, o criador", () => {
    expect(articleAuthorId({ created_by_id: 10, origin_by_id: 42 })).toBe(42);
    expect(articleAuthorId({ created_by_id: 10, origin_by_id: null })).toBe(10);
    expect(articleAuthorId({ created_by_id: 10 })).toBe(10);
    expect(articleAuthorId({ created_by_id: 10, origin_by_id: 10 })).toBe(10);
  });
});

describe("alterar o solicitante", () => {
  const base = { mode: "agent" as const, ticketGroupId: 5, managedGroupIds: [5, 6], closed: false };

  it("só a equipe do setor do chamado, e só enquanto não está Finalizado", () => {
    expect(requesterChangeBlock(base)).toBeNull();
    expect(requesterChangeBlock({ ...base, mode: "customer" })).toBeNull();
    expect(requesterChangeBlock({ ...base, mode: null })).toMatch(/não encontrado/);
    expect(requesterChangeBlock({ ...base, ticketGroupId: 7 })).toMatch(/equipe do setor/);
    expect(requesterChangeBlock({ ...base, managedGroupIds: [] })).toMatch(/equipe do setor/);
    expect(requesterChangeBlock({ ...base, closed: true })).toMatch(/finalizado/);
  });

  it("recusa o usuário de sistema, id inválido e a mesma pessoa", () => {
    expect(decideRequesterChange({ currentId: 10, chosenId: 42 })).toEqual({ ok: true });
    expect(decideRequesterChange({ currentId: 10, chosenId: 1 })).toMatchObject({ ok: false, code: "invalid_requester" });
    expect(decideRequesterChange({ currentId: 10, chosenId: Number.NaN })).toMatchObject({ ok: false, code: "invalid_requester" });
    expect(decideRequesterChange({ currentId: 10, chosenId: 10 })).toMatchObject({ ok: false, code: "same_requester" });
  });
});
