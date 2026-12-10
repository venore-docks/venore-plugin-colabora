import { describe, expect, it } from "vitest";
import { GLOBAL_RULE, PER_CLIENT_RULE, checkThrottle, formatPin, normalizePin, pinFromNumber, recordFailure, recordSuccess, type ThrottleState } from "./tv-pin";

describe("PIN", () => {
  it("aceita 6 dígitos, com ou sem separador", () => {
    expect(normalizePin("482915")).toBe("482915");
    expect(normalizePin("482 915")).toBe("482915");
    expect(normalizePin(" 482-915 ")).toBe("482915");
  });

  it("recusa tamanho errado e letras", () => {
    expect(normalizePin("12345")).toBeNull();
    expect(normalizePin("1234567")).toBeNull();
    expect(normalizePin("abc123")).toBeNull();
    expect(normalizePin("")).toBeNull();
  });

  it("completa com zeros à esquerda e formata em dois blocos", () => {
    expect(pinFromNumber(42)).toBe("000042");
    expect(pinFromNumber(1_000_007)).toBe("000007");
    expect(formatPin("482915")).toBe("482 915");
  });
});

describe("limite de tentativas", () => {
  const T0 = 1_000_000;

  it("5 erros travam por 1 minuto e destravam depois", () => {
    const state: ThrottleState = new Map();
    for (let i = 0; i < 4; i++) {
      recordFailure(state, "ip", T0 + i, PER_CLIENT_RULE);
      expect(checkThrottle(state, "ip", T0 + i).allowed).toBe(true);
    }
    recordFailure(state, "ip", T0 + 4, PER_CLIENT_RULE);
    const locked = checkThrottle(state, "ip", T0 + 5);
    expect(locked.allowed).toBe(false);
    if (!locked.allowed) expect(locked.retryInS).toBeGreaterThan(55);
    expect(checkThrottle(state, "ip", T0 + 4 + 60_000).allowed).toBe(true);
  });

  it("depois de destravar, a contagem recomeça do zero", () => {
    const state: ThrottleState = new Map();
    for (let i = 0; i < 5; i++) recordFailure(state, "ip", T0, PER_CLIENT_RULE);
    const later = T0 + 120_000;
    recordFailure(state, "ip", later, PER_CLIENT_RULE);
    expect(checkThrottle(state, "ip", later).allowed).toBe(true);
  });

  it("acerto limpa os erros e cada aparelho tem a sua conta", () => {
    const state: ThrottleState = new Map();
    for (let i = 0; i < 4; i++) recordFailure(state, "a", T0, PER_CLIENT_RULE);
    recordSuccess(state, "a");
    recordFailure(state, "a", T0, PER_CLIENT_RULE);
    expect(checkThrottle(state, "a", T0).allowed).toBe(true);
    for (let i = 0; i < 5; i++) recordFailure(state, "b", T0, PER_CLIENT_RULE);
    expect(checkThrottle(state, "b", T0).allowed).toBe(false);
    expect(checkThrottle(state, "a", T0).allowed).toBe(true);
  });

  it("o limite global é maior que o de um aparelho", () => {
    expect(GLOBAL_RULE.maxFailures).toBeGreaterThan(PER_CLIENT_RULE.maxFailures);
  });
});
