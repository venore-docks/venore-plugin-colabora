import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Requester } from "./requester";

// As buscas de chamados com o Zammad simulado: vão sem `expand`, os nomes vêm dos catálogos (lidos uma vez só) e, se
// algo não fecha, a mesma busca é refeita com `expand`.
const zammadRequest = vi.fn();
vi.mock("./zammad-client", () => ({ zammadRequest: (...args: unknown[]) => zammadRequest(...args) }));
vi.mock("./role-view", () => ({ readRoleView: async () => null }));
vi.mock("./ticket-store", () => ({ getTicketIdByNumber: vi.fn(async () => null), saveTicketNumber: vi.fn() }));

const { searchTickets, searchTicketsByOwner, searchOpenTicketsByOwner, searchTestTicketIds } = await import("./ticket-search");
const { clearSchemaCache } = await import("./schema");
const { loadDirUsers } = await import("./directory");
const requester = { email: "pessoa@exemplo.org" } as unknown as Requester;

function plain(id: number, extra: Record<string, unknown> = {}) {
  return { id, number: `37${id}`, title: `Chamado ${id}`, state_id: 1, group_id: 2, priority_id: 2, owner_id: 5, customer_id: 9, created_at: "2026-12-01T12:00:00.000Z", updated_at: "2026-12-02T12:00:00.000Z", ...extra };
}

const CATALOGS: Record<string, unknown> = {
  ticket_states: [
    { id: 1, name: "Novo", state_type_id: 1, active: true },
    { id: 4, name: "Finalizado", state_type_id: 5, active: true },
  ],
  ticket_priorities: [{ id: 2, name: "2 normal", active: true }],
  groups: [{ id: 2, name: "Tecnologia", parent_id: null, active: true }],
  object_manager_attributes: [],
  core_workflows: [],
};

let searches: Record<string, unknown>;
function paths(): string[] {
  return zammadRequest.mock.calls.map((call) => String(call[0]));
}
function searchCalls(): string[] {
  return paths().filter((path) => path.startsWith("tickets/search"));
}

beforeEach(() => {
  clearSchemaCache();
  searches = {};
  zammadRequest.mockReset().mockImplementation(async (path: string) => {
    if (path in CATALOGS) return { success: true, data: CATALOGS[path] };
    if (path.startsWith("tickets/search")) {
      const expanded = path.includes("expand=true");
      return { success: true, data: searches[expanded ? "expand" : "plain"] ?? [] };
    }
    return { success: false, error: { code: "colabora.request_failed", message: "inesperado" } };
  });
});

describe("searchTickets", () => {
  it("busca sem expand e põe os nomes pelos catálogos", async () => {
    searches.plain = [plain(1), plain(2, { state_id: 4 })];
    const result = await searchTicketsByOwner(requester, 5);
    if (!result.success) throw new Error("falhou");
    expect(result.data.map((ticket) => [ticket.id, ticket.state, ticket.group, ticket.priority])).toEqual([
      [1, "Novo", "Tecnologia", "2 normal"],
      [2, "Finalizado", "Tecnologia", "2 normal"],
    ]);
    expect(searchCalls()).toHaveLength(1);
    expect(searchCalls()[0]).not.toContain("expand");
    expect(searchCalls()[0]).toContain("owner_id%3A5");
  });

  it("vai em nome da pessoa", async () => {
    await searchTicketsByOwner(requester, 5);
    const call = zammadRequest.mock.calls.find((item) => String(item[0]).startsWith("tickets/search"));
    expect(call?.[1]).toEqual({ onBehalfOf: "pessoa@exemplo.org" });
  });

  it("só abertos: filtra pelo nome do estado posto pelo catálogo", async () => {
    searches.plain = [plain(1), plain(2, { state_id: 4 })];
    const result = await searchOpenTicketsByOwner(requester, 5);
    if (!result.success) throw new Error("falhou");
    expect(result.data.map((ticket) => ticket.id)).toEqual([1]);
  });

  it("várias buscas juntas leem cada catálogo uma vez só", async () => {
    searches.plain = [plain(1)];
    await Promise.all([searchTicketsByOwner(requester, 1), searchTicketsByOwner(requester, 5), searchTicketsByOwner(requester, 6)]);
    await searchTicketsByOwner(requester, 7);
    for (const catalog of Object.keys(CATALOGS)) expect(paths().filter((path) => path === catalog)).toHaveLength(1);
    expect(searchCalls()).toHaveLength(4);
  });

  it("id fora do catálogo: refaz a mesma busca com expand", async () => {
    searches.plain = [plain(1, { state_id: 99 })];
    searches.expand = [{ ...plain(1, { state_id: 99 }), state: "Estado novo", group: "Tecnologia", priority: "2 normal" }];
    const result = await searchTickets(requester, { query: "owner_id:5", limit: "100" });
    if (!result.success) throw new Error("falhou");
    expect(result.data[0].state).toBe("Estado novo");
    expect(searchCalls()).toHaveLength(2);
    expect(searchCalls()[1]).toContain("expand=true");
  });

  it("catálogo fora do ar: usa expand", async () => {
    zammadRequest.mockImplementation(async (path: string) => {
      if (path === "ticket_states") return { success: false, error: { code: "colabora.unreachable", message: "fora" } };
      if (path in CATALOGS) return { success: true, data: CATALOGS[path] };
      return { success: true, data: path.includes("expand=true") ? [{ ...plain(1), state: "Novo", group: "Tecnologia" }] : [plain(1)] };
    });
    const result = await searchTicketsByOwner(requester, 5);
    if (!result.success) throw new Error("falhou");
    expect(result.data[0].state).toBe("Novo");
  });

  it("busca que falha devolve o erro, sem tentar de novo com expand", async () => {
    zammadRequest.mockImplementation(async (path: string) => {
      if (path in CATALOGS) return { success: true, data: CATALOGS[path] };
      return { success: false, error: { code: "colabora.unreachable", message: "fora" } };
    });
    expect(await searchTicketsByOwner(requester, 5)).toMatchObject({ success: false, error: { code: "colabora.unreachable" } });
    expect(searchCalls()).toHaveLength(1);
  });
});

describe("searchTestTicketIds", () => {
  it("uma busca por tag, sem expand e sem ler catálogo", async () => {
    searches.plain = [plain(3), plain(4)];
    expect(await searchTestTicketIds(requester, ["teste", "homologacao"])).toEqual({ success: true, data: [3, 4] });
    expect(paths()).toHaveLength(2);
    expect(paths().every((path) => path.startsWith("tickets/search") && !path.includes("expand"))).toBe(true);
  });

  it("aceita o formato com assets", async () => {
    searches.plain = { tickets: [8, 9], tickets_count: 2, assets: {} };
    expect(await searchTestTicketIds(requester)).toEqual({ success: true, data: [8, 9] });
  });
});

describe("equipe (diretório)", () => {
  it("várias telas pedindo juntas leem papéis e equipe uma vez só", async () => {
    zammadRequest.mockImplementation(async (path: string) => {
      if (path === "roles?expand=true") {
        return {
          success: true,
          data: [
            { id: 2, name: "Agente", permissions: ["ticket.agent"], group_ids: {} },
            { id: 3, name: "Cliente", permissions: ["ticket.customer"], group_ids: {} },
            { id: 5, name: "TI - Administrador", permissions: ["ticket.agent", "report"], group_ids: {} },
          ],
        };
      }
      if (path === "users/me") return { success: true, data: { id: 1 } };
      if (path.startsWith("users/search")) return { success: true, data: [{ id: 7, email: "Ana@Exemplo.org", firstname: "Ana", lastname: "Agente", active: true, role_ids: [2], group_ids: {} }] };
      return { success: false, error: { code: "colabora.request_failed", message: "inesperado" } };
    });
    const loads = await Promise.all([loadDirUsers(), loadDirUsers(), loadDirUsers(), loadDirUsers(), loadDirUsers(), loadDirUsers()]);
    expect(loads.every((users) => users?.length === 1 && users[0].email === "ana@exemplo.org")).toBe(true);
    await loadDirUsers();
    expect(paths().filter((path) => path === "roles?expand=true")).toHaveLength(1);
    expect(paths().filter((path) => path === "users/me")).toHaveLength(1);
    // Uma busca por papel de atendimento (2 dos 3 papéis), não por tela.
    expect(paths().filter((path) => path.startsWith("users/search"))).toHaveLength(2);
  });

  it("leitura que falha não fica guardada: a próxima tenta de novo", async () => {
    zammadRequest.mockImplementation(async () => ({ success: false, error: { code: "colabora.unreachable", message: "fora" } }));
    expect(await loadDirUsers()).toBeNull();
    expect(await loadDirUsers()).toBeNull();
    expect(paths().filter((path) => path === "roles?expand=true")).toHaveLength(2);
  });
});
