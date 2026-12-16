import { describe, expect, it } from "vitest";
import type { TicketEquipment } from "../../contracts/types";
import { addTicketEquipment, type EquipmentAddPort, type EquipmentTicket } from "./service";

const NOTEBOOK: TicketEquipment = { id: "a1", assetNumber: "PAT-1", name: "Notebook Dell", locationName: "Sala 12", sectorName: "Tecnologia", href: "/patrimonio/tecnologia/equipamentos/a1" };
const TICKET: EquipmentTicket = { id: 501, number: "20270115001", title: "Não liga", closed: false, team: true };

function port(existing: TicketEquipment[] = [], overrides: Partial<EquipmentAddPort> = {}) {
  const linked: unknown[] = [];
  const value: EquipmentAddPort = {
    findTicketAsset: async (code) => (code === "PAT-1" ? { success: true, data: NOTEBOOK } : { success: false, error: { code: "NOT_FOUND", message: "Não encontramos." } }),
    listTicketAssets: async () => existing,
    linkTicketAssets: async (input) => {
      linked.push(input);
      return { success: true, data: [NOTEBOOK] };
    },
    max: 5,
    ...overrides,
  };
  return { value, linked };
}

const codeOf = async (result: ReturnType<typeof addTicketEquipment>) => {
  const done = await result;
  return done.success ? "ok" : done.error.code;
};

describe("incluir equipamento em chamado aberto", () => {
  it("a equipe inclui, e o Patrimônio recebe o chamado certo", async () => {
    const { value, linked } = port();
    const result = await addTicketEquipment(TICKET, "PAT-1", value);
    expect(result).toEqual({ success: true, data: NOTEBOOK });
    expect(linked).toEqual([{ assetIds: ["a1"], ticket: { id: 501, number: "20270115001", title: "Não liga" } }]);
  });

  it("solicitante e chamado encerrado não incluem, e nada é procurado", async () => {
    const { value, linked } = port();
    expect(await codeOf(addTicketEquipment({ ...TICKET, team: false }, "PAT-1", value))).toBe("colabora.equipment_team_only");
    expect(await codeOf(addTicketEquipment({ ...TICKET, closed: true }, "PAT-1", value))).toBe("colabora.equipment_ticket_closed");
    expect(linked).toEqual([]);
  });

  it("repassa a recusa do Patrimônio; não repete o equipamento nem passa do limite", async () => {
    expect(await codeOf(addTicketEquipment(TICKET, "NADA", port().value))).toBe("NOT_FOUND");
    expect(await codeOf(addTicketEquipment(TICKET, "PAT-1", port([NOTEBOOK]).value))).toBe("colabora.equipment_duplicate");
    const full = port([1, 2, 3, 4, 5].map((n) => ({ ...NOTEBOOK, id: `x${n}` })));
    expect(await codeOf(addTicketEquipment(TICKET, "PAT-1", full.value))).toBe("colabora.equipment_limit");
    expect(full.linked).toEqual([]);
  });

  it("se o Patrimônio não ligou o equipamento, avisa em vez de dizer que deu certo", async () => {
    const { value } = port([], { linkTicketAssets: async () => ({ success: true, data: [] }) });
    expect(await codeOf(addTicketEquipment(TICKET, "PAT-1", value))).toBe("colabora.equipment_not_linked");
  });
});
