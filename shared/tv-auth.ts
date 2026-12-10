import "server-only";
import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { OperationResult } from "@venore/plugin-sdk";
import { failure } from "./results";
import { GLOBAL_RULE, PER_CLIENT_RULE, checkThrottle, normalizePin, pinFromNumber, recordFailure, recordSuccess, type ThrottleState } from "./tv-pin";
import { findTvSession, insertTvSession, listTvScreenRows, touchTvSession, type TvScreenRow } from "./tv-store";

// Entrada da TV (v1.39.0): PIN de 6 dígitos → aparelho pareado (cookie com token aleatório; só o hash do token fica no
// banco). A TV não tem login de pessoa: quem a pareou é a tela de TV criada em /admin/colabora/tvs, que lê o Zammad em
// nome do dono dela (shared/tv-store.ts). Nada de PIN em setting (settings são de leitura pública).

export const TV_COOKIE = "colabora_tv";
// A TV renova o cookie a cada busca do quadro: na prática só expira se ficar desligada por tanto tempo.
export const TV_COOKIE_MAX_AGE_S = 30 * 24 * 60 * 60;

function hashPin(pin: string, salt: string): string {
  return scryptSync(pin, salt, 32).toString("hex");
}

export function makePinRecord(pin: string): { pinSalt: string; pinHash: string } {
  const pinSalt = randomBytes(16).toString("hex");
  return { pinSalt, pinHash: hashPin(pin, pinSalt) };
}

function pinMatches(pin: string, screen: Pick<TvScreenRow, "pinSalt" | "pinHash">): boolean {
  const expected = Buffer.from(screen.pinHash, "hex");
  const actual = Buffer.from(hashPin(pin, screen.pinSalt), "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// Um PIN novo que NENHUMA tela já usa (a TV acha a tela pelo PIN, então ele identifica a tela).
export async function generateUniquePin(): Promise<string> {
  const screens = await listTvScreenRows();
  for (let attempt = 0; attempt < 30; attempt++) {
    const pin = pinFromNumber(randomInt(0, 1_000_000));
    if (!screens.some((screen) => pinMatches(pin, screen))) return pin;
  }
  throw new Error("Não foi possível gerar um PIN livre.");
}

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

// Tentativas erradas, em memória (processo único do Coolify). Em `globalThis` porque o Next pode carregar o módulo mais de uma vez.
const holder = globalThis as typeof globalThis & { __colaboraTvThrottle?: ThrottleState };
const throttle = (holder.__colaboraTvThrottle ??= new Map());
const GLOBAL_KEY = "*";

export type TvPairing = { token: string; screenName: string };

export async function pairWithPin(rawPin: string, clientKey: string, userAgent: string | null, now: number = Date.now()): Promise<OperationResult<TvPairing>> {
  for (const key of [clientKey, GLOBAL_KEY]) {
    const check = checkThrottle(throttle, key, now);
    if (!check.allowed) return failure("tv_locked", `Muitas tentativas. Tente de novo em ${check.retryInS} s.`);
  }
  const pin = normalizePin(rawPin);
  const screens = pin ? await listTvScreenRows() : [];
  const screen = pin ? screens.find((candidate) => pinMatches(pin, candidate)) : undefined;
  if (!screen) {
    recordFailure(throttle, clientKey, now, PER_CLIENT_RULE);
    recordFailure(throttle, GLOBAL_KEY, now, GLOBAL_RULE);
    return failure("tv_wrong_pin", "PIN incorreto.");
  }
  recordSuccess(throttle, clientKey);
  const token = randomBytes(32).toString("base64url");
  await insertTvSession({ screenId: screen.id, tokenHash: tokenHash(token), userAgent: userAgent ? userAgent.slice(0, 200) : null });
  return { success: true, data: { token, screenName: screen.name } };
}

export function tvCookie(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${TV_COOKIE}=${token}; Path=/; Max-Age=${TV_COOKIE_MAX_AGE_S}; HttpOnly; SameSite=Lax${secure}`;
}

export function clearedTvCookie(): string {
  return `${TV_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`;
}

// A TV desta requisição: a tela a que ela está pareada (null = sem cookie, sessão apagada ou tela apagada).
export async function readTvSession(): Promise<{ screen: TvScreenRow; token: string } | null> {
  const token = (await cookies()).get(TV_COOKIE)?.value;
  if (!token) return null;
  const found = await findTvSession(tokenHash(token));
  if (!found) return null;
  await touchTvSession(found.session.id).catch(() => undefined);
  return { screen: found.screen, token };
}
