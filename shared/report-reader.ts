import "server-only";
import type { OperationResult } from "@venore/plugin-sdk";
import { getSetting, setSetting } from "@venore/plugin-sdk/settings";
import { z } from "zod";
import { REPORT_READER_SETTING_KEY } from "./permissions";
import { failure } from "./results";

// E-mail da conta do Zammad que lê os números para quem tem a flag Relatório Geral (/admin/colabora/relatorios).
// Vazio = a conta dona do token de integração. Leitura que falha = vazio (o relatório nunca cai por causa do setting).
const schema = z.object({ email: z.string().trim().toLowerCase().max(254).email().or(z.literal("")) });

export async function readReportReaderEmail(): Promise<string> {
  try {
    const result = await getSetting({ key: REPORT_READER_SETTING_KEY });
    if (!result.success || !result.data) return "";
    const parsed = schema.safeParse(result.data.value);
    return parsed.success ? parsed.data.email : "";
  } catch {
    console.warn("[colabora] conta de leitura do relatorio ilegivel; usando a conta da integracao");
    return "";
  }
}

export async function writeReportReaderEmail(email: unknown): Promise<OperationResult<string>> {
  const parsed = schema.safeParse({ email });
  if (!parsed.success) return failure("invalid_reader_email", "E-mail inválido.");
  const saved = await setSetting({ key: REPORT_READER_SETTING_KEY, value: parsed.data });
  if (!saved.success) return saved;
  return { success: true, data: parsed.data.email };
}
