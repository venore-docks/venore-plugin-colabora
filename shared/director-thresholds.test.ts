import { describe, expect, it } from "vitest";
import { DEFAULT_DIRECTOR_THRESHOLDS, parseDirectorThresholds } from "./director-thresholds";

describe("limites da situação (Visão da direção)", () => {
  it("setting ausente ou corrompido = o padrão", () => {
    expect(parseDirectorThresholds(undefined)).toEqual(DEFAULT_DIRECTOR_THRESHOLDS);
    expect(parseDirectorThresholds("x")).toEqual(DEFAULT_DIRECTOR_THRESHOLDS);
    expect(parseDirectorThresholds({ critOverdue: -3 })).toEqual(DEFAULT_DIRECTOR_THRESHOLDS);
    expect(parseDirectorThresholds({ critOverdue: 2.5 })).toEqual(DEFAULT_DIRECTOR_THRESHOLDS);
  });
  it("aceita valores válidos e completa o campo que faltou", () => {
    expect(parseDirectorThresholds({ critOverdue: 8, critUnassignedDays: 2 })).toEqual({ critOverdue: 8, critUnassignedDays: 2 });
    expect(parseDirectorThresholds({ critOverdue: 8 })).toEqual({ critOverdue: 8, critUnassignedDays: DEFAULT_DIRECTOR_THRESHOLDS.critUnassignedDays });
  });
});
