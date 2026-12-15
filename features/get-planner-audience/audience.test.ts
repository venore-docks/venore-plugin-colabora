import { describe, expect, it } from "vitest";
import { audienceOf, plannerStateChange } from "./audience";

describe("público do chamado para o planner", () => {
  it("e-mails em minúsculas, sem vazios nem repetidos", () => {
    expect(audienceOf(" Ana@FEM.test ", null, ["bia@fem.test", "BIA@fem.test", null, ""])).toEqual({ owner: "ana@fem.test", requester: null, managers: ["bia@fem.test"] });
  });
});

describe("plannerStateChange", () => {
  it("só pausa e finalização, e só quando o passo muda", () => {
    expect(plannerStateChange("em_andamento", "em_pausa")).toBe("paused");
    expect(plannerStateChange("concluido", "finalizado")).toBe("closed");
    expect(plannerStateChange("em_pausa", "em_pausa")).toBeNull();
    expect(plannerStateChange("em_pausa", "em_andamento")).toBeNull();
    expect(plannerStateChange(null, "concluido")).toBeNull();
  });
});
