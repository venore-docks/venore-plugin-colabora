import { formatGroupName } from "./format";

// Setores agrupados pelo setor principal (v1.18.1). O Zammad guarda "Pai::Filho"; o filtro mostra os principais numa
// linha e os subsetores do escolhido numa segunda. Puro: testado em sector-tree.test.ts.
//
//   ?setor=<id>     um setor exato (principal sem subsetores, ou um subsetor)
//   ?area=<nome>    um setor principal INTEIRO: ele (se existir como grupo) e todos os subsetores

export type GroupRef = { id: number; name: string };
export type SectorChild = { id: number; label: string };
// `groupId`: o grupo do próprio setor principal, quando existe no Zammad.
export type SectorNode = { area: string; label: string; groupId: number | null; children: SectorChild[] };
export type SectorSelection = { groupId?: number; area?: string };

function rootOf(name: string): string {
  return (name.split("::")[0] ?? name).trim();
}

export function buildSectorTree(groups: readonly GroupRef[]): SectorNode[] {
  const byArea = new Map<string, SectorNode>();
  for (const group of groups) {
    const area = rootOf(group.name);
    const node = byArea.get(area) ?? { area, label: formatGroupName(area), groupId: null, children: [] };
    if (group.name.includes("::")) {
      const label = formatGroupName(group.name.split("::").slice(1).join("::"));
      node.children.push({ id: group.id, label });
    } else node.groupId = group.id;
    byArea.set(area, node);
  }
  for (const node of byArea.values()) node.children.sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  return [...byArea.values()].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

// Os grupos que a seleção cobre (null = todos). Seleção que não existe na árvore vale "todos".
export function selectedGroupIds(tree: readonly SectorNode[], selection: SectorSelection): number[] | null {
  if (selection.area !== undefined) {
    const node = tree.find((candidate) => candidate.area === selection.area);
    if (node) return [...(node.groupId !== null ? [node.groupId] : []), ...node.children.map((child) => child.id)];
  }
  if (selection.groupId !== undefined) {
    const known = tree.some((node) => node.groupId === selection.groupId || node.children.some((child) => child.id === selection.groupId));
    if (known) return [selection.groupId];
  }
  return null;
}

// A seleção já normalizada (o que a tela marca como ativo): área inteira, um grupo ou nada.
export function normalizeSelection(tree: readonly SectorNode[], selection: SectorSelection): SectorSelection {
  if (selection.area !== undefined && tree.some((node) => node.area === selection.area)) return { area: selection.area };
  if (selection.groupId !== undefined && selectedGroupIds(tree, { groupId: selection.groupId })) return { groupId: selection.groupId };
  return {};
}

// O setor principal aberto (o escolhido, ou o pai do subsetor escolhido).
export function activeArea(tree: readonly SectorNode[], selection: SectorSelection): SectorNode | null {
  if (selection.area !== undefined) return tree.find((node) => node.area === selection.area) ?? null;
  if (selection.groupId === undefined) return null;
  return tree.find((node) => node.groupId === selection.groupId || node.children.some((child) => child.id === selection.groupId)) ?? null;
}

export function parseArea(value: string | undefined): string | undefined {
  const text = value?.trim();
  return text ? text.slice(0, 200) : undefined;
}

// Quantos chips cabem recolhidos (o resto vai para "+N"); o escolhido sempre aparece.
export const VISIBLE_CHIPS = 4;

export function visibleItems<T>(items: readonly T[], isSelected: (item: T) => boolean, expanded: boolean, limit = VISIBLE_CHIPS): { shown: T[]; hidden: number } {
  if (expanded || items.length <= limit + 1) return { shown: [...items], hidden: 0 };
  const shown = items.slice(0, limit);
  const selected = items.find(isSelected);
  if (selected !== undefined && !shown.includes(selected)) shown.push(selected);
  return { shown, hidden: items.length - shown.length };
}
