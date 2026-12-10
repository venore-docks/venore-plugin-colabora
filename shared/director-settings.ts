import "server-only";
import { getSetting } from "@venore/plugin-sdk/settings";
import { DEFAULT_DIRECTOR_THRESHOLDS, parseDirectorThresholds, type DirectorThresholds } from "./director-thresholds";

export const DIRECTOR_THRESHOLDS_SETTING_KEY = "colabora.director-thresholds";

// Limites da situação dos setores (Visão da direção). Leitura que falha = o padrão: a tela nunca cai por causa disso.
export async function readDirectorThresholds(): Promise<DirectorThresholds> {
  try {
    const result = await getSetting({ key: DIRECTOR_THRESHOLDS_SETTING_KEY });
    if (!result.success || !result.data) return DEFAULT_DIRECTOR_THRESHOLDS;
    return parseDirectorThresholds(result.data.value);
  } catch {
    console.warn("[colabora] limites da visao da direcao ilegiveis; usando o padrao");
    return DEFAULT_DIRECTOR_THRESHOLDS;
  }
}
