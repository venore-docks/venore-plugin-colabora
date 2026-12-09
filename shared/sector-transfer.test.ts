import { describe, expect, it } from "vitest";
import { FEM_SCHEMA_LIVE } from "./__fixtures__/fem-schema-live";
import { TRANSFER_REASON_MAX, transferBlock, transferGroupsAllowedByZammad, transferNote, transferTargetStep, validateTransferReason } from "./sector-transfer";

const base = { mode: "agent" as const, supervisor: true, worker: false, closed: false, step: "novo" as const };

describe("transferir para outro setor", () => {
  it("gestor do setor e responsável transferem; solicitante e quem não atende, não", () => {
    expect(transferBlock(base)).toBeNull();
    expect(transferBlock({ ...base, supervisor: false, worker: true, step: "em_andamento" })).toBeNull();
    expect(transferBlock({ ...base, supervisor: false, worker: false })).toMatch(/Só quem atende/);
    expect(transferBlock({ ...base, mode: "customer" })).toMatch(/equipe/);
    expect(transferBlock({ ...base, mode: null })).toMatch(/equipe/);
  });

  it("chamado finalizado ou concluído (o solicitante decide) não muda de setor", () => {
    expect(transferBlock({ ...base, closed: true, step: "finalizado" })).toMatch(/finalizado/);
    expect(transferBlock({ ...base, step: "concluido" })).toMatch(/concluído/);
    // Não autorizado não encerra (só Finalizado encerra): ainda dá para mandar ao setor certo.
    expect(transferBlock({ ...base, step: "nao_autorizado" })).toBeNull();
    expect(transferBlock({ ...base, step: null })).toBeNull();
  });

  it("volta a Novo no setor de destino; já em Novo ou fora do fluxo, mantém o estado", () => {
    expect(transferTargetStep("em_analise", true)).toBe("novo");
    expect(transferTargetStep("em_andamento", true)).toBe("novo");
    expect(transferTargetStep("novo", true)).toBeNull();
    expect(transferTargetStep(null, true)).toBeNull();
    expect(transferTargetStep("em_analise", false)).toBeNull();
  });

  it("motivo obrigatório e com limite", () => {
    expect(validateTransferReason("")).toMatch(/Conte/);
    expect(validateTransferReason("   ")).toMatch(/Conte/);
    expect(validateTransferReason(null)).toMatch(/Conte/);
    expect(validateTransferReason("É a manutenção que passa o cabo.")).toBeNull();
    expect(validateTransferReason("x".repeat(TRANSFER_REASON_MAX + 1))).toMatch(/até/);
  });

  it("destinos seguem os Core Workflows de grupo da tela de edição (recorte real da FEM)", () => {
    // Função de cliente da Manutenção (10) + a de cliente (3): o workflow 29 tira os setores e o 31 devolve a Manutenção.
    // Tecnologia › Suporte (19) fica de fora: o Zammad responde "Invalid value 19 for field group_id".
    const maintenanceClient = transferGroupsAllowedByZammad(FEM_SCHEMA_LIVE, [3, 10])!;
    expect(maintenanceClient.has(1)).toBe(true);
    expect(maintenanceClient.has(19)).toBe(false);
    expect(maintenanceClient.has(21)).toBe(false);
    // Com "Tecnologia - Cliente" (12), Suporte e Desenvolvimento voltam.
    const withTech = transferGroupsAllowedByZammad(FEM_SCHEMA_LIVE, [3, 10, 12])!;
    expect([1, 19, 21].every((id) => withTech.has(id))).toBe(true);
    // Sem nenhuma função de cliente, nenhum workflow de grupo vale: sem restrição.
    expect(transferGroupsAllowedByZammad(FEM_SCHEMA_LIVE, [2])).toBeNull();
  });

  it("nota diz de onde, para onde, quem e por quê", () => {
    expect(transferNote({ from: "Tecnologia", to: "Manutenção", by: "Ana", reason: "  Passar cabo na eletrocalha é da manutenção. " })).toBe(
      "Transferido de Tecnologia para Manutenção por Ana.\nMotivo: Passar cabo na eletrocalha é da manutenção.",
    );
  });
});
