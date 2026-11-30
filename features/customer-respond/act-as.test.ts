import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Requester } from "../../shared/requester";

// "Agir como" de ponta a ponta no servidor (handler → guarda → serviço → auditoria → nota), com o Zammad simulado:
// tag `teste` obrigatória, `X-On-Behalf-Of` com o id do alvo no Zammad, auditoria gravada e nota interna no chamado.

const zammadRequest = vi.fn();
const recordAuditEvent = vi.fn();
let requester: Requester;
let tags: string[] = ["teste"];

vi.mock("@venore/plugin-sdk/observability", () => ({
  beginOperation: () => ({}),
  endOperation: () => undefined,
  recordAuditEvent: (...args: unknown[]) => recordAuditEvent(...args),
}));
vi.mock("../../shared/zammad-client", () => ({ zammadRequest: (...args: unknown[]) => zammadRequest(...args) }));
vi.mock("../../shared/requester", () => ({ resolveRequester: async () => ({ success: true, data: requester }) }));
vi.mock("../../shared/own-ticket", () => ({
  loadOwnTicket: async () => ({ success: true, data: { id: 175, number: "37169", state: "Concluído", customer_id: 77 } }),
  canManageTicketState: async () => false,
}));

const { customerRespondHandler } = await import("./handler");

const GABRIEL = { actorId: "p-gabriel", email: "gabriel@exemplo.org", name: "Gabriel Negri", avatarMediaId: null, image: null, zammadUser: { id: 77, role_ids: [3] } };
const ACTING = { adminActorId: "p-admin", adminName: "Ana Admin", adminEmail: "ana@exemplo.org", mode: "act" as const };

beforeEach(() => {
  zammadRequest.mockReset();
  recordAuditEvent.mockReset();
  tags = ["teste"];
  delete process.env.COLABORA_ACT_AS_ALLOW_REAL;
  requester = { ...GABRIEL, viewAs: ACTING } as unknown as Requester;
  zammadRequest.mockImplementation(async (path: string) => (path.startsWith("tags?") ? { success: true, data: { tags } } : { success: true, data: { id: 900 } }));
});

const writes = () => zammadRequest.mock.calls.filter(([, options]) => options?.method === "POST" || options?.method === "PUT");

describe("agir como: customer-respond", () => {
  it("envia a decisão com X-On-Behalf-Of = id do alvo no Zammad, audita e deixa nota interna", async () => {
    const result = await customerRespondHandler({ ticketId: 175, action: "approve", reason: null });
    expect(result.success).toBe(true);

    const [decision, note] = writes();
    expect(decision[0]).toBe("ticket_articles");
    expect(decision[1]).toMatchObject({ method: "POST", onBehalfOf: "77" });
    expect(decision[1].body).toMatchObject({ ticket_id: 175, subject: "[APROVADO]", sender: "Customer" });

    // Nota interna como o ADMIN real (o alvo é cliente: artigo dele o Zammad tornaria público).
    expect(note[1]).toMatchObject({ method: "POST", onBehalfOf: "ana@exemplo.org" });
    expect(note[1].body).toMatchObject({ ticket_id: 175, type: "note", internal: true });
    expect(note[1].body.body).toContain("Ação executada por Ana Admin em nome de Gabriel Negri (modo Agir como).");

    expect(recordAuditEvent).toHaveBeenCalledTimes(1);
    const audit = recordAuditEvent.mock.calls[0][0];
    expect(audit).toMatchObject({ action: "colabora.act-as.customer-respond", actor: { id: "p-admin", type: "user" }, outcome: "success" });
    expect(audit.detail).toMatchObject({ adminActorId: "p-admin", targetActorId: "p-gabriel", targetZammadUserId: 77, ticketId: 175, blocked: false });
  });

  it("chamado sem a tag teste: nada é escrito, a tentativa fica auditada", async () => {
    tags = ["urgente"];
    const result = await customerRespondHandler({ ticketId: 175, action: "approve", reason: null });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.code).toBe("colabora.act_as_blocked");
    expect(writes()).toHaveLength(0);
    expect(recordAuditEvent.mock.calls[0][0]).toMatchObject({ outcome: "failure", detail: { blocked: true } });
  });

  it("com COLABORA_ACT_AS_ALLOW_REAL=1, chamado real é aceito", async () => {
    tags = ["urgente"];
    process.env.COLABORA_ACT_AS_ALLOW_REAL = "1";
    const result = await customerRespondHandler({ ticketId: 175, action: "approve", reason: null });
    expect(result.success).toBe(true);
  });

  it("recusa do Zammad vira mensagem clara com o nome do alvo, auditada como falha e sem nota", async () => {
    zammadRequest.mockImplementation(async (path: string) =>
      path.startsWith("tags?")
        ? { success: true, data: { tags } }
        : { success: false, error: { code: "colabora.forbidden", message: "O Zammad não permitiu esta ação (Not authorized)." } },
    );
    const result = await customerRespondHandler({ ticketId: 175, action: "approve", reason: null });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.message).toMatch(/^O Zammad recusou a ação de Gabriel Negri: /);
    expect(writes()).toHaveLength(1);
    expect(recordAuditEvent.mock.calls[0][0]).toMatchObject({ outcome: "failure", detail: { error: "colabora.forbidden" } });
  });

  it("fora do agir como: e-mail no header, sem guarda, sem auditoria nem nota", async () => {
    requester = { ...GABRIEL, viewAs: null } as unknown as Requester;
    tags = [];
    const result = await customerRespondHandler({ ticketId: 175, action: "approve", reason: null });
    expect(result.success).toBe(true);
    expect(writes()).toHaveLength(1);
    expect(writes()[0][1].onBehalfOf).toBe("gabriel@exemplo.org");
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });
});
