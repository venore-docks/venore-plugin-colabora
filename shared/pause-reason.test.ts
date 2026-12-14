import { describe, expect, it } from "vitest";
import { needsPauseDetail, pauseDetailError, pauseReasonOf, pauseReasonText } from "./pause-reason";

const labels = new Map([
  ["urgencia", "Urgência / outro chamado"],
  ["outro", "Outro"],
]);

describe("motivo da pausa", () => {
  it("só o Outro pede a razão escrita", () => {
    expect([needsPauseDetail("outro"), needsPauseDetail(" outro "), needsPauseDetail("urgencia"), needsPauseDetail(null)]).toEqual([true, true, false, false]);
  });

  it("valida a razão do Outro e ignora o texto nas outras opções", () => {
    expect(pauseDetailError("outro", "")).toBe("Escreva o motivo da pausa.");
    expect(pauseDetailError("outro", "  ab ")).toBe("Escreva o motivo da pausa.");
    expect(pauseDetailError("outro", "x".repeat(201))).toMatch(/até 200/);
    expect(pauseDetailError("outro", "Aguardando a peça do fornecedor")).toBeNull();
    expect(pauseDetailError("urgencia", "")).toBeNull();
  });

  it("monta o rótulo: opção do Zammad e, no Outro, o texto", () => {
    expect(pauseReasonText("urgencia", labels)).toBe("Urgência / outro chamado");
    expect(pauseReasonText("outro", labels, "Falta energia no bloco")).toBe("Outro: Falta energia no bloco");
    expect(pauseReasonText("outro", labels, "  ")).toBe("Outro");
    expect(pauseReasonText("nova_opcao", labels)).toBe("nova_opcao");
    expect(pauseReasonText("", labels)).toBeNull();
  });

  it("lê o campo do chamado vindo da busca", () => {
    expect(pauseReasonOf({ motivo_pausa: " urgencia " }, "motivo_pausa")).toBe("urgencia");
    expect(pauseReasonOf({ motivo_pausa: null }, "motivo_pausa")).toBe("");
    expect(pauseReasonOf({}, "motivo_pausa")).toBe("");
  });
});
