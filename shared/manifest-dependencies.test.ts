import { describe, expect, it } from "vitest";
import { colaboraManifest } from "../manifest";

// O Planner declara o Colabora como dependência opcional. Se o Colabora declarar o Planner de volta, o core vê o ciclo
// colabora → planner (dependência opcional também conta) e bloqueia os dois plugins em /admin/plugins.
describe("manifesto do Colabora", () => {
  it("não declara o Planner em dependencies (usa por importActivePluginBarrel)", () => {
    expect((colaboraManifest.dependencies ?? []).map((dependency) => dependency.pluginKey)).not.toContain("planner");
  });
});
