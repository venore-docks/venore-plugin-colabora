// PIN da tela de TV (v1.39.0). Puro: testado em tv-pin.test.ts. O PIN tem 6 dígitos, aparece UMA vez (ao criar ou renovar) e
// a TV o digita no teclado da tela ou no controle remoto. Quem confere (hash com sal) é shared/tv-auth.ts.

export const PIN_LENGTH = 6;

// Só dígitos, exatamente 6 (aceita "482 915" e "482-915"). null = inválido.
export function normalizePin(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  return digits.length === PIN_LENGTH ? digits : null;
}

export function pinFromNumber(value: number): string {
  return String(Math.abs(Math.trunc(value)) % 10 ** PIN_LENGTH).padStart(PIN_LENGTH, "0");
}

// "482 915": como o PIN é mostrado ao administrador.
export function formatPin(pin: string): string {
  return `${pin.slice(0, 3)} ${pin.slice(3)}`;
}

// ---- Limite de tentativas ----------------------------------------------------------------------------------------------
// 5 erros seguidos de um mesmo aparelho/endereço travam a entrada por 1 minuto; o conjunto de todos os aparelhos tem um
// limite maior (quem tenta de vários endereços também esbarra). Estado em memória: serve ao processo único do Coolify.

export type ThrottleRule = { maxFailures: number; lockMs: number };
export type ThrottleState = Map<string, { failures: number; lockedUntil: number }>;

export const PER_CLIENT_RULE: ThrottleRule = { maxFailures: 5, lockMs: 60_000 };
export const GLOBAL_RULE: ThrottleRule = { maxFailures: 20, lockMs: 60_000 };

export type ThrottleCheck = { allowed: true } | { allowed: false; retryInS: number };

export function checkThrottle(state: ThrottleState, key: string, now: number): ThrottleCheck {
  const entry = state.get(key);
  if (!entry || entry.lockedUntil <= now) return { allowed: true };
  return { allowed: false, retryInS: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)) };
}

export function recordFailure(state: ThrottleState, key: string, now: number, rule: ThrottleRule): void {
  const current = state.get(key);
  // Trava vencida: recomeça a contagem.
  const base = current && current.lockedUntil > 0 && current.lockedUntil <= now ? { failures: 0, lockedUntil: 0 } : (current ?? { failures: 0, lockedUntil: 0 });
  const failures = base.failures + 1;
  state.set(key, failures >= rule.maxFailures ? { failures: 0, lockedUntil: now + rule.lockMs } : { failures, lockedUntil: 0 });
}

export function recordSuccess(state: ThrottleState, key: string): void {
  state.delete(key);
}
