import { activeArea, type SectorNode, type SectorSelection } from "../../shared/sector-tree";
import type { SectorChipLink } from "./sector-filter";

// Os chips do filtro de setores a partir da árvore e da seleção atual. `href` monta o link de uma seleção mantendo os
// outros filtros da tela. Setor principal sem subsetores filtra pelo grupo dele; com subsetores, pela área inteira.
// `countOf` (opcional; Fila e Início): quantos chamados há nos grupos dados; o número do chip é esse. Sem ele (Tempos), o
// chip não tem número (v1.33.6: antes mostrava quantos subsetores o setor principal tem, e parecia contagem de chamados).
export function sectorFilterLinks(tree: readonly SectorNode[], selection: SectorSelection, href: (selection: SectorSelection) => string, countOf?: (groupIds: number[]) => number) {
  const open = activeArea(tree, selection);
  const idsOf = (node: SectorNode) => [...(node.groupId !== null ? [node.groupId] : []), ...node.children.map((child) => child.id)];
  const all: SectorChipLink = {
    key: "todos",
    label: "Todos os setores",
    href: href({}),
    active: selection.area === undefined && selection.groupId === undefined,
    count: countOf?.(tree.flatMap(idsOf)),
  };
  const areas: SectorChipLink[] = tree.map((node) =>
    node.children.length === 0 && node.groupId !== null
      ? { key: node.area, label: node.label, href: href({ groupId: node.groupId }), active: selection.groupId === node.groupId, count: countOf?.([node.groupId]) }
      : { key: node.area, label: node.label, href: href({ area: node.area }), active: open?.area === node.area, count: countOf?.(idsOf(node)) },
  );
  const sub =
    open && open.children.length > 0
      ? {
          all: { key: `area:${open.area}`, label: `Todo ${open.label}`, href: href({ area: open.area }), active: selection.area === open.area, count: countOf?.(idsOf(open)) },
          chips: [
            // Chamados no próprio setor principal (sem subsetor).
            ...(open.groupId !== null
              ? [{ key: String(open.groupId), label: "Geral", href: href({ groupId: open.groupId }), active: selection.groupId === open.groupId, count: countOf?.([open.groupId]) }]
              : []),
            ...open.children.map((child) => ({ key: String(child.id), label: child.label, href: href({ groupId: child.id }), active: selection.groupId === child.id, count: countOf?.([child.id]) })),
          ],
        }
      : null;
  return { all, areas, sub };
}
