import { describe, expect, it } from "vitest";
import { activeArea, buildSectorTree, normalizeSelection, parseArea, selectedGroupIds, visibleItems } from "./sector-tree";

const groups = [
  { id: 1, name: "Tecnologia" },
  { id: 2, name: "Tecnologia::Suporte" },
  { id: 3, name: "Tecnologia::Acesso a sistemas" },
  { id: 4, name: "Manutenção" },
  // setor principal que não existe como grupo, só os subsetores
  { id: 5, name: "Recursos Humanos::Benefícios" },
];
const tree = buildSectorTree(groups);

describe("árvore de setores", () => {
  it("agrupa pelo setor principal, em ordem alfabética", () => {
    expect(tree.map((node) => [node.label, node.groupId, node.children.map((child) => child.label)])).toEqual([
      ["Manutenção", 4, []],
      ["Recursos Humanos", null, ["Benefícios"]],
      ["Tecnologia", 1, ["Acesso a sistemas", "Suporte"]],
    ]);
  });

  it("subsetor de subsetor vira 'Filho > Neto'", () => {
    expect(buildSectorTree([{ id: 9, name: "TI::Redes::Wi-Fi" }])[0].children[0].label).toBe("Redes > Wi-Fi");
  });
});

describe("seleção", () => {
  it("área inteira inclui o principal e os subsetores", () => {
    expect(selectedGroupIds(tree, { area: "Tecnologia" })).toEqual([1, 3, 2]);
    expect(selectedGroupIds(tree, { area: "Recursos Humanos" })).toEqual([5]);
  });

  it("um grupo exato; desconhecido vale todos", () => {
    expect(selectedGroupIds(tree, { groupId: 2 })).toEqual([2]);
    expect(selectedGroupIds(tree, { groupId: 99 })).toBeNull();
    expect(selectedGroupIds(tree, { area: "Nada" })).toBeNull();
    expect(selectedGroupIds(tree, {})).toBeNull();
  });

  it("normaliza e acha o principal aberto", () => {
    expect(normalizeSelection(tree, { area: "Nada", groupId: 2 })).toEqual({ groupId: 2 });
    expect(normalizeSelection(tree, { groupId: 99 })).toEqual({});
    expect(activeArea(tree, { groupId: 2 })?.area).toBe("Tecnologia");
    expect(activeArea(tree, { area: "Recursos Humanos" })?.area).toBe("Recursos Humanos");
    expect(activeArea(tree, {})).toBeNull();
  });

  it("lê a área da URL", () => {
    expect(parseArea("  Tecnologia ")).toBe("Tecnologia");
    expect(parseArea("")).toBeUndefined();
  });
});

describe("chips recolhidos", () => {
  const items = ["a", "b", "c", "d", "e", "f", "g"];

  it("mostra 4 e conta o resto; o escolhido sempre aparece", () => {
    expect(visibleItems(items, () => false, false)).toEqual({ shown: ["a", "b", "c", "d"], hidden: 3 });
    expect(visibleItems(items, (item) => item === "g", false)).toEqual({ shown: ["a", "b", "c", "d", "g"], hidden: 2 });
  });

  it("aberto mostra tudo; sobrando só um, mostra tudo (sem '+1')", () => {
    expect(visibleItems(items, () => false, true).hidden).toBe(0);
    expect(visibleItems(["a", "b", "c", "d", "e"], () => false, false)).toEqual({ shown: ["a", "b", "c", "d", "e"], hidden: 0 });
  });
});
