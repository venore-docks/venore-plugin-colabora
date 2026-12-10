import { z } from "zod";

// Limites da "situação" de cada setor na Visão da direção (Crítico / Atenção / Em dia). Puro: testado em
// director-thresholds.test.ts. Os valores padrão são uma PROPOSTA, não uma meta da instituição: ficam no setting
// `colabora.director-thresholds` (shared/director-settings.ts) para a direção trocar sem mexer no código.
//
//   Crítico:  `critOverdue` ou mais prazos vencidos, OU chamado sem responsável há mais de `critUnassignedDays` dias.
//   Atenção:  pelo menos 1 vencido ou 1 sem responsável.
//   Em dia:   nenhum dos dois.
export type DirectorThresholds = { critOverdue: number; critUnassignedDays: number };

export const DEFAULT_DIRECTOR_THRESHOLDS: DirectorThresholds = { critOverdue: 5, critUnassignedDays: 3 };

export const directorThresholdsSchema = z.object({
  critOverdue: z.number().int().min(1).max(999),
  critUnassignedDays: z.number().int().min(1).max(365),
});

// Setting ausente, corrompido ou com campo inválido = o padrão daquele campo (a tela nunca cai por causa do setting).
export function parseDirectorThresholds(value: unknown): DirectorThresholds {
  if (!value || typeof value !== "object") return DEFAULT_DIRECTOR_THRESHOLDS;
  const merged = { ...DEFAULT_DIRECTOR_THRESHOLDS, ...(value as Record<string, unknown>) };
  const parsed = directorThresholdsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_DIRECTOR_THRESHOLDS;
}
