import { effectiveAccess, ownsGroup, type DirRole, type DirUser } from "./team-rules";

// Quem LÊ o quadro de uma tela de TV (v1.40.0). A tela é criada pelo administrador do Colabora, que pode não enxergar
// chamado nenhum no Zammad; os chamados são lidos em nome de gestores dos setores da tela (quem tem Alterar/Completo no
// grupo). Escolha gulosa: o gestor que cobre mais setores primeiro, para poucas leituras (cada uma é uma leitura da equipe
// em cache). Gestor de verdade (papel com `report` ou `admin`) ganha de quem só tem acesso ao grupo. Puro: tv-readers.test.ts.
export type TvReader = { user: DirUser; groupIds: number[] };

function isManagerUser(user: DirUser, roles: DirRole[]): boolean {
  return roles.some((role) => user.roleIds.includes(role.id) && (role.permissions.includes("report") || role.permissions.includes("admin")));
}

export function pickReaders(groupIds: readonly number[], users: readonly DirUser[], roles: DirRole[]): { readers: TvReader[]; uncovered: number[] } {
  const wanted = new Set(groupIds);
  const candidates = users
    .filter((user) => user.active && user.email)
    .map((user) => {
      const access = effectiveAccess(user, roles);
      return { user, owned: [...wanted].filter((id) => ownsGroup(access, id)), manager: isManagerUser(user, roles) };
    })
    .filter((candidate) => candidate.owned.length > 0);

  const readers: TvReader[] = [];
  const left = new Set(wanted);
  while (left.size > 0) {
    let best: { user: DirUser; gain: number[]; manager: boolean } | null = null;
    for (const candidate of candidates) {
      const gain = candidate.owned.filter((id) => left.has(id));
      if (gain.length === 0) continue;
      const better =
        !best || gain.length > best.gain.length || (gain.length === best.gain.length && ((candidate.manager && !best.manager) || (candidate.manager === best.manager && candidate.user.id < best.user.id)));
      if (better) best = { user: candidate.user, gain, manager: candidate.manager };
    }
    if (!best) break;
    readers.push({ user: best.user, groupIds: best.gain.sort((a, b) => a - b) });
    for (const id of best.gain) left.delete(id);
  }
  return { readers, uncovered: [...left].sort((a, b) => a - b) };
}
