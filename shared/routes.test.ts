import { describe, expect, it } from "vitest";
import { APP_SURFACE, PORTAL_SURFACE, PORTAL_TICKET_BASE } from "./routes";

describe("URL do chamado", () => {
  it("usa o número do chamado, não o id interno", () => {
    expect(PORTAL_SURFACE.detail("37117")).toBe("/colabora/chamado/37117");
    expect(APP_SURFACE.detail(37117)).toBe("/ext/colabora/app/chamado/37117");
  });

  it("o link por id fica sob /chamado/id/, que não colide com um número", () => {
    expect(PORTAL_SURFACE.detailById(1234)).toBe("/colabora/chamado/id/1234");
    expect(APP_SURFACE.detailById(1234)).toBe("/ext/colabora/app/chamado/id/1234");
    expect(`${PORTAL_TICKET_BASE}/1234`).toBe(PORTAL_SURFACE.detailById(1234));
  });
});
