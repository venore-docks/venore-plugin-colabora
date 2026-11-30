import { createHmac, timingSafeEqual } from "node:crypto";

// Webhook do Zammad (v1.20.0): com "Token de assinatura HMAC SHA1" preenchido no webhook, o Zammad manda o cabeçalho
// `X-Hub-Signature: sha1=<hex>` = HMAC-SHA1 do corpo CRU com esse token. Testado em webhook-signature.test.ts.
export function signZammadBody(body: string, secret: string): string {
  return `sha1=${createHmac("sha1", secret).update(body, "utf8").digest("hex")}`;
}

export function isValidZammadSignature(body: string, header: string | null, secret: string): boolean {
  if (!header || !secret) return false;
  const expected = Buffer.from(signZammadBody(body, secret));
  const received = Buffer.from(header.trim().toLowerCase());
  return expected.length === received.length && timingSafeEqual(expected, received);
}

// Id do chamado no corpo do webhook: o padrão do Zammad (`{ ticket: { id } }`) ou um corpo próprio com `ticket_id`.
export function webhookTicketId(payload: unknown): number | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const ticket = record.ticket && typeof record.ticket === "object" ? (record.ticket as Record<string, unknown>) : null;
  const raw = ticket?.id ?? record.ticket_id;
  const id = typeof raw === "string" ? Number(raw) : raw;
  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : null;
}
