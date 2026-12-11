import { describe, expect, it } from "vitest";
import { TagCache } from "./tag-cache";

function setup(maxEntries?: number) {
  let time = 0;
  const cache = new TagCache({ ttlMs: 60_000, shortTtlMs: 1000, maxEntries, now: () => time });
  return { cache, tick: (ms: number) => (time += ms) };
}

const A = { id: 1, updated_at: "2026-12-11T10:00:00.000Z" };

describe("TagCache", () => {
  it("devolve a tag guardada enquanto o updated_at for o mesmo", () => {
    const { cache, tick } = setup();
    cache.set(A, ["teste"]);
    tick(59_999);
    expect(cache.get(A)).toEqual(["teste"]);
  });

  it("chamado sem tags também fica guardado (lista vazia não é ausência)", () => {
    const { cache } = setup();
    cache.set(A, []);
    expect(cache.get(A)).toEqual([]);
  });

  it("updated_at mudou (tag entrou ou saiu): lê de novo", () => {
    const { cache } = setup();
    cache.set(A, ["teste"]);
    expect(cache.get({ id: 1, updated_at: "2026-12-11T10:05:00.000Z" })).toBeNull();
  });

  it("vence no prazo", () => {
    const { cache, tick } = setup();
    cache.set(A, ["teste"]);
    tick(60_000);
    expect(cache.get(A)).toBeNull();
  });

  it("sem updated_at vale só o prazo curto", () => {
    const { cache, tick } = setup();
    cache.set({ id: 2 }, ["x"]);
    tick(999);
    expect(cache.get({ id: 2 })).toEqual(["x"]);
    tick(1);
    expect(cache.get({ id: 2 })).toBeNull();
  });

  it("leitura que falhou fica vazia só pelo prazo curto", () => {
    const { cache, tick } = setup();
    cache.set(A, null);
    expect(cache.get(A)).toEqual([]);
    tick(1000);
    expect(cache.get(A)).toBeNull();
  });

  it("uma entrada por chamado: a nova substitui a antiga", () => {
    const { cache } = setup();
    cache.set(A, ["antiga"]);
    const newer = { id: 1, updated_at: "2026-12-11T11:00:00.000Z" };
    cache.set(newer, ["nova"]);
    expect(cache.get(newer)).toEqual(["nova"]);
    expect(cache.get(A)).toBeNull();
  });

  it("cheio: sai o mais antigo", () => {
    const { cache } = setup(2);
    cache.set({ id: 1, updated_at: "a" }, ["1"]);
    cache.set({ id: 2, updated_at: "a" }, ["2"]);
    cache.set({ id: 3, updated_at: "a" }, ["3"]);
    expect(cache.get({ id: 1, updated_at: "a" })).toBeNull();
    expect(cache.get({ id: 2, updated_at: "a" })).toEqual(["2"]);
    expect(cache.get({ id: 3, updated_at: "a" })).toEqual(["3"]);
  });
});
