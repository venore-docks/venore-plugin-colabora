import "server-only";
import type { OperationResult } from "@venore/plugin-sdk";
import { getSetting, setSetting } from "@venore/plugin-sdk/settings";
import { TEST_RULES_SETTING_KEY } from "./permissions";
import { failure } from "./results";
import { DEFAULT_TEST_RULES, parseTestRules, testRulesSchema, type TestRules } from "./test-tickets";

// Regras de "chamado de teste" (setting `colabora.test-rules`, editado em /admin/colabora/testes). O critério fica em
// shared/test-tickets.ts (puro). Leitura que falha = o padrão: estatística nunca cai por causa do setting.
export async function readTestRules(): Promise<TestRules> {
  try {
    const result = await getSetting({ key: TEST_RULES_SETTING_KEY });
    if (!result.success || !result.data) return DEFAULT_TEST_RULES;
    return parseTestRules(result.data.value);
  } catch {
    console.warn("[colabora] regras de chamado de teste ilegiveis; usando o padrao");
    return DEFAULT_TEST_RULES;
  }
}

export async function writeTestRules(rules: unknown): Promise<OperationResult<TestRules>> {
  const parsed = testRulesSchema.safeParse(rules);
  if (!parsed.success) return failure("invalid_test_rules", "Regras inválidas: confira os campos e tente de novo.");
  const saved = await setSetting({ key: TEST_RULES_SETTING_KEY, value: parsed.data });
  if (!saved.success) return saved;
  return { success: true, data: parsed.data };
}
