import { describe, expect, it } from "vitest";
import { beginNavigation, isNavigating } from "./navigation-store";

describe("navegação em andamento", () => {
  it("vale enquanto houver algum link pendente e solta quando todos terminam", () => {
    const first = beginNavigation();
    const second = beginNavigation();
    expect(isNavigating()).toBe(true);
    first();
    expect(isNavigating()).toBe(true);
    second();
    expect(isNavigating()).toBe(false);
  });

  it("encerrar duas vezes não deixa o contador negativo nem solta outra navegação", () => {
    const end = beginNavigation();
    end();
    end();
    const other = beginNavigation();
    expect(isNavigating()).toBe(true);
    other();
    expect(isNavigating()).toBe(false);
  });
});
