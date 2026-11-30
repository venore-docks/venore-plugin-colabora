import { beforeEach, describe, expect, it, vi } from "vitest";

// Ligar o "agir como" é decidido no SERVIDOR: permissão `colabora.act-as` e alvo que não administra o portal.

const state = { viewAs: true, actAs: true, targetIsAdmin: false };
const startViewAs = vi.fn();
const recordAuditEvent = vi.fn();

vi.mock("@venore/plugin-sdk/auth", () => ({ getCurrentUser: async () => ({ success: true, data: { name: "Ana Admin" } }), searchUsers: vi.fn() }));
vi.mock("@venore/plugin-sdk/observability", () => ({ recordAuditEvent: (...args: unknown[]) => recordAuditEvent(...args) }));
vi.mock("../../shared/view-as", () => ({
  canViewAs: async () => (state.viewAs ? { allowed: true, actorId: "p-admin" } : { allowed: false, actorId: null }),
  canActAs: async () => state.actAs,
  isPortalAdmin: async () => state.targetIsAdmin,
  findViewAsTarget: async (id: string) => ({ id, name: "Felipe Cardoso", email: "felipe@exemplo.org", hasAccess: true }),
  readViewAs: async () => null,
  startViewAs: (...args: unknown[]) => startViewAs(...args),
  stopViewAs: async () => undefined,
}));

const { startViewAsHandler } = await import("./handler");

beforeEach(() => {
  Object.assign(state, { viewAs: true, actAs: true, targetIsAdmin: false });
  startViewAs.mockReset();
  recordAuditEvent.mockReset();
  delete process.env.COLABORA_ACT_AS_ALLOW_REAL;
});

describe("ligar o agir como", () => {
  it("sem permissão de admin: forbidden (403), nada ligado", async () => {
    state.viewAs = false;
    const result = await startViewAsHandler("p-felipe", "act");
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.code).toBe("colabora.forbidden");
    expect(startViewAs).not.toHaveBeenCalled();
  });

  it("admin sem colabora.act-as: forbidden no agir como, mas pode só ver", async () => {
    state.actAs = false;
    const act = await startViewAsHandler("p-felipe", "act");
    expect(act.success).toBe(false);
    if (!act.success) expect(act.error.code).toBe("colabora.forbidden");
    expect(startViewAs).not.toHaveBeenCalled();

    expect((await startViewAsHandler("p-felipe", "read")).success).toBe(true);
    expect(startViewAs).toHaveBeenCalledWith("p-admin", "p-felipe", "read");
  });

  it("alvo administrador do portal: bloqueado, salvo com a flag", async () => {
    state.targetIsAdmin = true;
    const blocked = await startViewAsHandler("p-felipe", "act");
    expect(blocked.success).toBe(false);
    if (!blocked.success) expect(blocked.error.code).toBe("colabora.act_as_admin_target");

    process.env.COLABORA_ACT_AS_ALLOW_REAL = "1";
    expect((await startViewAsHandler("p-felipe", "act")).success).toBe(true);
  });

  it("liga o agir como e audita o início", async () => {
    const result = await startViewAsHandler("p-felipe", "act");
    expect(result).toMatchObject({ success: true, data: { id: "p-felipe", mode: "act" } });
    expect(startViewAs).toHaveBeenCalledWith("p-admin", "p-felipe", "act");
    expect(recordAuditEvent.mock.calls[0][0]).toMatchObject({ action: "colabora.act-as.start", actor: { id: "p-admin" }, outcome: "success" });
  });

  it("modo padrão é só leitura", async () => {
    await startViewAsHandler("p-felipe");
    expect(startViewAs).toHaveBeenCalledWith("p-admin", "p-felipe", "read");
    expect(recordAuditEvent).not.toHaveBeenCalled();
  });
});
