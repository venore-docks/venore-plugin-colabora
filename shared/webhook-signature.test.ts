import { describe, expect, it } from "vitest";
import { isValidZammadSignature, signZammadBody, webhookTicketId } from "./webhook-signature";

describe("assinatura do webhook do Zammad", () => {
  const body = JSON.stringify({ ticket: { id: 42 } });
  it("aceita a assinatura certa e recusa corpo, segredo ou cabeçalho errados", () => {
    const header = signZammadBody(body, "segredo");
    expect(header).toMatch(/^sha1=[0-9a-f]{40}$/);
    expect(isValidZammadSignature(body, header, "segredo")).toBe(true);
    expect(isValidZammadSignature(body, header.toUpperCase().replace("SHA1", "sha1"), "segredo")).toBe(true);
    expect(isValidZammadSignature(`${body} `, header, "segredo")).toBe(false);
    expect(isValidZammadSignature(body, header, "outro")).toBe(false);
    expect(isValidZammadSignature(body, null, "segredo")).toBe(false);
    expect(isValidZammadSignature(body, "sha1=abc", "segredo")).toBe(false);
    expect(isValidZammadSignature(body, header, "")).toBe(false);
  });

  it("acha o id do chamado no corpo padrão ou próprio", () => {
    expect(webhookTicketId({ ticket: { id: 42 } })).toBe(42);
    expect(webhookTicketId({ ticket_id: "7" })).toBe(7);
    expect(webhookTicketId({ ticket: { id: "x" } })).toBeNull();
    expect(webhookTicketId(null)).toBeNull();
  });
});
