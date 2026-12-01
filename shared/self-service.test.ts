import { describe, expect, it } from "vitest";
import type { WizardConfig } from "../contracts/types";
import { SUPORTE, SUPPORT_TIPS_SCHEMA } from "./__fixtures__/support-tips-schema";
import { composeBody, toZammadValues, validateFields, type Answers } from "./answers";
import { buildSectorForms, resolveForm } from "./form";
import { SELF_RESOLVED_FIELD, fieldsUntilTip, isSelfResolvedTicket, isTipField, resolvedTip, selfResolvedDescription, selfResolvedTitle } from "./self-service";

// Dicas de autoatendimento contra o recorte real da FEM + a configuração pedida ao Zammad para Tecnologia::Suporte.

const EMPTY: WizardConfig = { intro: null, appName: null, groups: {} };
const built = buildSectorForms(SUPPORT_TIPS_SCHEMA, EMPTY);
const sector = built.sectors.find((candidate) => candidate.groupId === SUPORTE)!;
const resolve = (answers: Answers) => resolveForm(built.rules, SUPORTE, sector.presentation, answers);
const names = (answers: Answers) => resolve(answers).fields.map((field) => field.name);
const tipsShown = (answers: Answers) => names(answers).filter((name) => name.startsWith("dica_"));
const base = { local_fisico: undefined, item_atendimento: "projetor_tv" } as Answers;

describe("dicas de autoatendimento (Suporte)", () => {
  it("todas as regras novas são avaliadas e o campo de marcação nunca é perguntado", () => {
    expect(built.unsupported).toEqual([]);
    expect(names({})).not.toContain(SELF_RESOLVED_FIELD);
    expect(names({ item_atendimento: "computador", dica_computador_reiniciar: true })).not.toContain(SELF_RESOLVED_FIELD);
  });

  it("sem item escolhido, nenhuma dica; cada item mostra só a sua primeira dica", () => {
    expect(tipsShown({})).toEqual([]);
    expect(tipsShown({ item_atendimento: "computador" })).toEqual(["dica_computador_reiniciar"]);
    expect(tipsShown({ item_atendimento: "projetor_tv" })).toEqual(["dica_projetor_energia"]);
    expect(tipsShown({ item_atendimento: "internet_wifi" })).toEqual(["dica_internet_wifi"]);
    expect(tipsShown({ item_atendimento: "impressora" })).toEqual([]);
  });

  it("a dica é obrigatória, Sim/Não, sem valor padrão (a pessoa responde de fato)", () => {
    const tip = resolve(base).fields.find((field) => field.name === "dica_projetor_energia")!;
    expect(tip).toMatchObject({ type: "boolean", required: true, defaultValue: null });
    expect(isTipField(tip)).toBe(true);
    expect(validateFields([tip], base)).toEqual({ dica_projetor_energia: "Responda esta pergunta para continuar." });
  });

  it("Não libera a próxima dica, na MESMA etapa do item, na ordem", () => {
    const answers = { ...base, dica_projetor_energia: false, dica_projetor_entrada: false };
    expect(tipsShown(answers)).toEqual(["dica_projetor_energia", "dica_projetor_entrada", "dica_projetor_controle"]);
    const step = resolve(answers).steps.find((candidate) => candidate.fields.some((field) => field.name === "item_atendimento"))!;
    expect(step.fields.map((field) => field.name)).toEqual(["item_atendimento", "dica_projetor_energia", "dica_projetor_entrada", "dica_projetor_controle"]);
  });

  it("Sim para a cadeia: a dica seguinte não aparece e a resposta antiga dela é descartada", () => {
    const resolved = resolve({ ...base, dica_projetor_energia: true, dica_projetor_entrada: false });
    expect(tipsShown(resolved.answers)).toEqual(["dica_projetor_energia"]);
    expect(resolved.answers).not.toHaveProperty("dica_projetor_entrada");
    expect(resolvedTip(resolved.fields, resolved.answers)?.name).toBe("dica_projetor_energia");
  });

  it("trocar o item tira as respostas das dicas do item anterior", () => {
    const resolved = resolve({ item_atendimento: "computador", dica_projetor_energia: false });
    expect(resolved.answers).not.toHaveProperty("dica_projetor_energia");
  });

  it("resolvedTip: só Sim conta; Não ou sem resposta = null", () => {
    const fields = resolve({ ...base, dica_projetor_energia: false }).fields;
    expect(resolvedTip(fields, { ...base, dica_projetor_energia: false })).toBeNull();
    expect(resolvedTip(fields, base)).toBeNull();
    expect(resolvedTip(fields, { ...base, dica_projetor_energia: false, dica_projetor_entrada: true })?.name).toBe("dica_projetor_entrada");
  });

  it("fieldsUntilTip: campos das etapas até a dica; o que vem depois não é cobrado nem enviado", () => {
    const answers = { ...base, local_fisico: undefined, dica_projetor_energia: true };
    const resolved = resolve(answers);
    const until = fieldsUntilTip(resolved.steps, "dica_projetor_energia").map((field) => field.name);
    expect(until.at(-1)).toBe("dica_projetor_energia");
    expect(until).toContain("item_atendimento");
    expect(until).toContain("local_fisico");
    expect(until).not.toContain("identificacao_equipamento");
    expect(until).not.toContain("data_atendimento");
  });

  it("o resumo do chamado traz cada dica com Sim/Não, para a equipe ler", () => {
    const answers: Answers = { item_atendimento: "projetor_tv", dica_projetor_energia: false, dica_projetor_entrada: true };
    const resolved = resolve(answers);
    const tip = resolvedTip(resolved.fields, resolved.answers)!;
    const fields = fieldsUntilTip(resolved.steps, tip.name);
    expect(toZammadValues(fields, resolved.answers)).toMatchObject({ dica_projetor_energia: false, dica_projetor_entrada: true });
    const body = composeBody(selfResolvedDescription(tip), fields, resolved.answers, "Aberto pelo Portal.");
    expect(body).toContain("Resolvido pelo próprio colaborador");
    expect(body).toContain("Confira se o projetor ou a TV está na tomada e com a luz acesa. Resolveu?</strong>: Não");
    expect(body).toContain("(botão Source ou Input). Resolveu?</strong>: Sim");
  });

  it("título gerado e leitura do chamado resolvido", () => {
    expect(selfResolvedTitle("Tecnologia > Suporte")).toBe("Resolvido na abertura: Tecnologia > Suporte");
    expect(isSelfResolvedTicket({ resolvido_na_abertura: true })).toBe(true);
    expect(isSelfResolvedTicket({ resolvido_na_abertura: false })).toBe(false);
    expect(isSelfResolvedTicket({})).toBe(false);
  });

  it("isTipField: só booleano com o prefixo dica_", () => {
    expect(isTipField({ name: "dica_x", type: "boolean" })).toBe(true);
    expect(isTipField({ name: "dica_x", type: "select" })).toBe(false);
    expect(isTipField({ name: "orcamento_previo", type: "boolean" })).toBe(false);
  });
});
