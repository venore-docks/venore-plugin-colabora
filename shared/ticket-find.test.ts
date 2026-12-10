import { describe, expect, it } from "vitest";
import { highlightParts, isSearchable, parseFindQuery, rankCandidates, scoreCandidate, type FindCandidate } from "./ticket-find";

const base = { group: "Suporte > Impressoras", requesterName: "Mariana Costa", ownerName: "Diego Alves", updatedAt: "2026-12-01T10:00:00Z" };
const make = (number: string, title: string, extra: Partial<FindCandidate> = {}): FindCandidate => ({ number, title, ...base, ...extra });

describe("parseFindQuery", () => {
  it("reconhece número com e sem #", () => {
    expect(parseFindQuery("37117").digits).toBe("37117");
    expect(parseFindQuery(" #37117 ").digits).toBe("37117");
    expect(parseFindQuery("# 371").digits).toBe("371");
  });
  it("um dígito só não é busca por número", () => {
    expect(parseFindQuery("3").digits).toBeNull();
    expect(isSearchable(parseFindQuery("3"))).toBe(false);
  });
  it("texto vira palavras sem acento e sem caixa", () => {
    expect(parseFindQuery("Impressora  AÇÃO").words).toEqual(["impressora", "acao"]);
  });
  it("vazio não é pesquisável", () => {
    expect(isSearchable(parseFindQuery("   "))).toBe(false);
  });
  it("limita o tamanho do que vai à busca", () => {
    expect(parseFindQuery("a".repeat(500)).raw).toHaveLength(80);
  });
});

describe("scoreCandidate", () => {
  it("número exato > começo > pedaço", () => {
    const q = (v: string) => parseFindQuery(v);
    const c = make("37117", "x");
    expect(scoreCandidate(c, q("37117"))).toBe(100);
    expect(scoreCandidate(c, q("371"))).toBe(60);
    expect(scoreCandidate(c, q("711"))).toBe(30);
    expect(scoreCandidate(c, q("999"))).toBe(0);
  });
  it("texto: todas as palavras precisam bater, ignorando acento", () => {
    const c = make("1", "Reserva do auditório");
    expect(scoreCandidate(c, parseFindQuery("auditorio reserva"))).toBeGreaterThan(0);
    expect(scoreCandidate(c, parseFindQuery("auditorio piscina"))).toBe(0);
  });
  it("acha pelo solicitante e pelo responsável, e pelo setor", () => {
    const c = make("1", "Toner");
    expect(scoreCandidate(c, parseFindQuery("mariana"))).toBeGreaterThan(0);
    expect(scoreCandidate(c, parseFindQuery("diego"))).toBeGreaterThan(0);
    expect(scoreCandidate(c, parseFindQuery("impressoras"))).toBeGreaterThan(0);
  });
  it("sem nomes (visão do solicitante) não acha por pessoa", () => {
    const c = make("1", "Toner", { requesterName: null, ownerName: null });
    expect(scoreCandidate(c, parseFindQuery("mariana"))).toBe(0);
  });
  it("bater no título vale mais do que bater só no setor", () => {
    const noTitulo = make("1", "Impressora quebrada");
    const noSetor = make("2", "Toner", { group: "Impressora" });
    expect(scoreCandidate(noTitulo, parseFindQuery("impressora"))).toBeGreaterThan(scoreCandidate(noSetor, parseFindQuery("impressora")));
  });
});

describe("rankCandidates", () => {
  it("ordena pela pontuação e, empatando, pelo mais recente", () => {
    const list = [
      make("37100", "a", { updatedAt: "2026-12-01T10:00:00Z" }),
      make("37117", "b", { updatedAt: "2026-11-01T10:00:00Z" }),
      make("37171", "c", { updatedAt: "2026-12-05T10:00:00Z" }),
    ];
    expect(rankCandidates(list, parseFindQuery("37117")).map((c) => c.number)).toEqual(["37117"]);
    expect(rankCandidates(list, parseFindQuery("371")).map((c) => c.number)).toEqual(["37171", "37100", "37117"]);
  });
  it("respeita o limite", () => {
    const list = Array.from({ length: 30 }, (_, i) => make(String(37000 + i), "Impressora"));
    expect(rankCandidates(list, parseFindQuery("impressora"), 5)).toHaveLength(5);
  });
});

describe("highlightParts", () => {
  it("destaca ignorando acento e caixa, devolvendo o texto original", () => {
    expect(highlightParts("Reserva do Auditório", ["auditorio"])).toEqual([
      { text: "Reserva do ", match: false },
      { text: "Auditório", match: true },
    ]);
  });
  it("destaca várias ocorrências e várias palavras", () => {
    const parts = highlightParts("toner da impressora do toner", ["toner", "impress"]);
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(["toner", "impress", "toner"]);
  });
  it("sem termos devolve o texto inteiro", () => {
    expect(highlightParts("abc", [])).toEqual([{ text: "abc", match: false }]);
  });
  it("o que se junta numa palavra vira um trecho só", () => {
    expect(highlightParts("abcd", ["ab", "bc"])).toEqual([
      { text: "abc", match: true },
      { text: "d", match: false },
    ]);
  });
});
