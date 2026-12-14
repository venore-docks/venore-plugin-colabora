import { describe, expect, it } from "vitest";
import { conversationJump, countLabel, splitOpening } from "./conversation-jump";

const now = new Date("2026-12-14T15:00:00Z");
const msg = (role: "me" | "team" | "customer", authorName: string, minutesAgo: number, text = "oi", internal = false) => ({
  role,
  internal,
  authorName,
  text,
  createdAt: new Date(now.getTime() - minutesAgo * 60_000).toISOString(),
});

describe("pedido e atalho da conversa", () => {
  it("o pedido é a 1ª mensagem; nota interna no início não vira pedido", () => {
    const opening = msg("customer", "Maria", 300);
    const reply = msg("me", "João", 200);
    expect(splitOpening([opening, reply])).toEqual({ opening, rest: [reply] });
    const note = msg("me", "João", 300, "nota", true);
    expect(splitOpening([note, reply])).toEqual({ opening: null, rest: [note, reply] });
    expect(splitOpening([])).toEqual({ opening: null, rest: [] });
  });

  it("conta as mensagens depois do pedido", () => {
    expect(countLabel(0)).toBe("Ainda sem mensagens");
    expect(countLabel(1)).toBe("1 mensagem");
    expect(countLabel(4)).toBe("4 mensagens");
  });

  it("atalho comum: quantas mensagens e quem falou por último", () => {
    const jump = conversationJump([msg("me", "João", 200), msg("customer", "Maria Souza", 180)], null, now);
    expect(jump).toEqual({ countLabel: "2 mensagens", lastLabel: "última de Maria Souza, há 3 h", fresh: null });
    expect(conversationJump([msg("me", "João", 5)], null, now).lastLabel).toBe("última de você, há 5 min");
    expect(conversationJump([], null, now)).toEqual({ countLabel: "Ainda sem mensagens", lastLabel: null, fresh: null });
  });

  it("equipe: o solicitante respondeu vira o aviso, com a última mensagem dele", () => {
    const rest = [msg("customer", "Maria Souza", 90, "antiga"), msg("me", "João", 60), msg("customer", "Maria Souza", 5, "  Obrigada,\n fico no aguardo. ")];
    expect(conversationJump(rest, "customer", now).fresh).toEqual({ title: "Maria Souza respondeu há 5 min", excerpt: "Obrigada, fico no aguardo." });
  });

  it("solicitante: a equipe respondeu; nota interna nunca vira aviso; sem texto = anexo", () => {
    const rest = [msg("me", "Maria", 90), msg("team", "João", 30, ""), msg("team", "Ana", 10, "nota", true)];
    expect(conversationJump(rest, "team", now).fresh).toEqual({ title: "A equipe respondeu há 30 min", excerpt: "(anexo)" });
    expect(conversationJump([msg("me", "Maria", 9)], "team", now).fresh).toBeNull();
  });
});
