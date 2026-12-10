import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Requester } from "./requester";

// Chamado recém-criado: a busca do Zammad ainda volta vazia e o número precisa abrir mesmo assim.
const zammadRequest = vi.fn();
const getTicketIdByNumber = vi.fn();
vi.mock("./zammad-client", () => ({ zammadRequest: (...args: unknown[]) => zammadRequest(...args) }));
vi.mock("./ticket-store", () => ({ getTicketIdByNumber: (...args: unknown[]) => getTicketIdByNumber(...args), saveTicketNumber: vi.fn() }));

const { findTicketIdByNumber } = await import("./ticket-search");
const requester = { email: "pessoa@exemplo.org" } as unknown as Requester;

beforeEach(() => {
  zammadRequest.mockReset().mockResolvedValue({ success: true, data: [] });
  getTicketIdByNumber.mockReset().mockResolvedValue(null);
});

describe("findTicketIdByNumber", () => {
  it("usa a busca do Zammad quando ela já acha, sem consultar o registro", async () => {
    zammadRequest.mockResolvedValue({ success: true, data: [{ id: 9, number: "37228" }] });
    expect(await findTicketIdByNumber(requester, "37228")).toEqual({ success: true, data: 9 });
    expect(getTicketIdByNumber).not.toHaveBeenCalled();
  });

  it("busca vazia logo após a criação: usa o registro do portal", async () => {
    getTicketIdByNumber.mockResolvedValue(9);
    expect(await findTicketIdByNumber(requester, "37228")).toEqual({ success: true, data: 9 });
  });

  it("sem registro continua 'não encontrado', também com o banco fora do ar", async () => {
    expect(await findTicketIdByNumber(requester, "37228")).toMatchObject({ success: false, error: { code: "ticket_not_found" } });
    getTicketIdByNumber.mockRejectedValue(new Error("db"));
    expect(await findTicketIdByNumber(requester, "37228")).toMatchObject({ success: false, error: { code: "ticket_not_found" } });
  });
});
