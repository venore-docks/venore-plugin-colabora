import "server-only";
import { loadDirRoles, loadDirUsers } from "./directory";
import type { Requester } from "./requester";
import { findZammadUserByEmail } from "./schema";
import { pickReaders } from "./tv-readers";

// O plugin lê o Zammad em nome de GESTORES dos setores da tela (o Zammad só devolve o que a pessoa enxerga; quem cria a
// tela é o administrador do Colabora, que pode não enxergar chamado nenhum). Cada leitor cobre os setores que gerencia
// (shared/tv-readers.ts); falha segura: setor sem gestor ativo no Zammad não aparece, em vez de usar um acesso maior.
export async function readersForGroups(groupIds: readonly number[]): Promise<{ requesters: { requester: Requester; groupIds: number[] }[]; uncovered: number[] }> {
  const [users, roles] = await Promise.all([loadDirUsers(), loadDirRoles()]);
  if (!users || !roles) return { requesters: [], uncovered: [...groupIds] };
  const { readers, uncovered } = pickReaders(groupIds, users, roles);
  const requesters = await Promise.all(
    readers.map(async (reader) => {
      const found = await findZammadUserByEmail(reader.user.email ?? "");
      if (!found.success || !found.data?.active) return null;
      const requester: Requester = { actorId: `tv:${reader.user.id}`, email: reader.user.email ?? "", name: reader.user.name, avatarMediaId: null, image: null, zammadUser: found.data, viewAs: null };
      return { requester, groupIds: reader.groupIds };
    }),
  );
  const ok = requesters.filter((entry): entry is { requester: Requester; groupIds: number[] } => entry !== null);
  const covered = new Set(ok.flatMap((entry) => entry.groupIds));
  return { requesters: ok, uncovered: groupIds.filter((id) => !covered.has(id)) };
}

