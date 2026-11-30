import { describe, expect, it } from "vitest";
import { actAsAllowReal, actAsCreateBlock, actAsNoteText, actAsTargetBlock, actAsTicketBlock, summarizeActAsInput, writeAs } from "./act-as";

describe("agir como: regras", () => {
  it("só chamado com a tag teste (qualquer caixa); tags ilegíveis bloqueiam", () => {
    expect(actAsTicketBlock(["teste"], false)).toBeNull();
    expect(actAsTicketBlock(["urgente", "TESTE"], false)).toBeNull();
    expect(actAsTicketBlock(["urgente"], false)).toMatch(/tag “teste”/);
    expect(actAsTicketBlock([], false)).not.toBeNull();
    expect(actAsTicketBlock(null, false)).toMatch(/tags do chamado/);
  });

  it("a flag libera chamados reais, criação e alvo administrador", () => {
    expect(actAsTicketBlock(["urgente"], true)).toBeNull();
    expect(actAsTicketBlock(null, true)).toBeNull();
    expect(actAsCreateBlock(false)).not.toBeNull();
    expect(actAsCreateBlock(true)).toBeNull();
    expect(actAsTargetBlock(true, false)).toMatch(/administrador/);
    expect(actAsTargetBlock(true, true)).toBeNull();
    expect(actAsTargetBlock(false, false)).toBeNull();
  });

  it("flag desligada por padrão; só '1' liga", () => {
    expect(actAsAllowReal({})).toBe(false);
    expect(actAsAllowReal({ COLABORA_ACT_AS_ALLOW_REAL: "true" })).toBe(false);
    expect(actAsAllowReal({ COLABORA_ACT_AS_ALLOW_REAL: "1" })).toBe(true);
  });

  it("X-On-Behalf-Of: id do Zammad no agir como; e-mail fora dele", () => {
    const base = { email: "gabriel@exemplo.org", zammadUser: { id: 77 } };
    expect(writeAs({ ...base, viewAs: { mode: "act" } })).toBe("77");
    expect(writeAs({ ...base, viewAs: null })).toBe("gabriel@exemplo.org");
    expect(writeAs({ ...base, viewAs: { mode: "read" } })).toBe("gabriel@exemplo.org");
  });

  it("nota interna nomeia o admin e o alvo", () => {
    expect(actAsNoteText("Ana Admin", "Gabriel Negri")).toBe("Ação executada por Ana Admin em nome de Gabriel Negri (modo Agir como).");
  });

  it("resumo da auditoria sem texto, motivo ou anexos", () => {
    const summary = summarizeActAsInput({
      ticketId: 175,
      message: "texto sigiloso do chamado",
      reason: "motivo",
      attachments: [{ base64: "AAAA" }, { base64: "BBBB" }],
      asAgent: true,
      action: "approve",
      answers: { cpf: "123" },
    });
    expect(summary).toEqual({ ticketId: 175, messageLength: 25, reasonLength: 6, attachments: 2, asAgent: true, action: "approve" });
    expect(JSON.stringify(summary)).not.toContain("sigiloso");
  });
});
