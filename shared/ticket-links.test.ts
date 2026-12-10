import { beforeEach, describe, expect, it, vi } from "vitest";

// Vínculos vão pela conta da integração: quem pede a outro setor não tem leitura no filho e o Zammad recusaria.
const zammadRequest = vi.fn();
vi.mock("./zammad-client", () => ({ zammadRequest: (...args: unknown[]) => zammadRequest(...args) }));

const { linkChild, loadLinkedTickets } = await import("./ticket-links");

beforeEach(() => {
  zammadRequest.mockReset();
  zammadRequest.mockImplementation(async (path: string) => {
    if (path === "users/me") return { success: true, data: { id: 665 } };
    if (path.startsWith("links?")) return { success: true, data: { links: [{ link_type: "child", link_object: "Ticket", link_object_value: 200 }] } };
    if (path.startsWith("tickets/")) return { success: true, data: { id: 200, state: "Novo" } };
    return { success: true, data: {} };
  });
});

const actors = () => zammadRequest.mock.calls.filter(([path]) => path !== "users/me").map(([, options]) => options.onBehalfOf);

describe("vínculos pai/filho", () => {
  it("vincula em nome da conta da integração", async () => {
    expect(await linkChild(100, { id: 200, number: "37200" })).toEqual({ success: true, data: null });
    expect(actors()).toEqual(["665", "665"]);
  });

  it("lê pai e filhos pela conta da integração", async () => {
    const result = await loadLinkedTickets(100);
    expect(result.children.map((child) => child.id)).toEqual([200]);
    expect(actors()).toEqual(["665", "665"]);
  });
});
