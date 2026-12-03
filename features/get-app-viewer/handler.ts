import { isStaff, isSupervisor } from "../../shared/access-rules";
import { isDirectorFor, staffRoleFor } from "../../shared/directory";
import { resolveRequester } from "../../shared/requester";
import type { GetAppViewerResult } from "./types";

export async function getAppViewerHandler(): Promise<GetAppViewerResult> {
  const requester = await resolveRequester();
  if (!requester.success) return requester;
  const [role, isDirector] = await Promise.all([staffRoleFor(requester.data), isDirectorFor(requester.data)]);
  const name = requester.data.name ?? requester.data.email;
  return {
    success: true,
    data: {
      role,
      // O Diretor Geral só recebe o relatório: mesmo com leitura nos grupos do Zammad, não ganha fila, equipe nem atribuídos.
      isDirector,
      isStaff: !isDirector && isStaff(role),
      isSupervisor: !isDirector && isSupervisor(role),
      name,
      viewingAs: requester.data.viewAs ? { name, email: requester.data.email, acting: requester.data.viewAs.mode === "act" } : null,
    },
  };
}
