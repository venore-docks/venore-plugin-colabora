import { isStaff, isSupervisor } from "../../shared/access-rules";
import { isDirectorFor, staffRoleFor } from "../../shared/directory";
import { portalActorId } from "../../shared/report-access";
import { isReportViewer } from "../../shared/report-viewers-store";
import { resolveRequester } from "../../shared/requester";
import { getCurrentUser } from "@venore/plugin-sdk/auth";
import type { GetAppViewerResult } from "./types";

export async function getAppViewerHandler(): Promise<GetAppViewerResult> {
  const requester = await resolveRequester();
  if (!requester.success) {
    // Sem conta no Zammad (ou sem a permissão do Colabora), mas com a flag Relatório Geral: só a Visão da direção.
    const actorId = await portalActorId();
    if (actorId && (await isReportViewer(actorId))) {
      const current = await getCurrentUser();
      const name = (current.success && current.data ? (current.data.name ?? current.data.email) : null) ?? "Relatório Geral";
      return { success: true, data: { role: "customer", isDirector: false, hasGeneralReport: true, reportOnly: true, isStaff: false, isSupervisor: false, name, viewingAs: null } };
    }
    return requester;
  }
  const [role, isDirector, hasGeneralReport] = await Promise.all([
    staffRoleFor(requester.data),
    isDirectorFor(requester.data),
    requester.data.viewAs ? Promise.resolve(false) : isReportViewer(requester.data.actorId),
  ]);
  const name = requester.data.name ?? requester.data.email;
  return {
    success: true,
    data: {
      role,
      // O Diretor Geral só recebe o relatório: mesmo com leitura nos grupos do Zammad, não ganha fila, equipe nem atribuídos.
      isDirector,
      hasGeneralReport: hasGeneralReport && !isDirector,
      reportOnly: false,
      isStaff: !isDirector && isStaff(role),
      isSupervisor: !isDirector && isSupervisor(role),
      name,
      viewingAs: requester.data.viewAs ? { name, email: requester.data.email, acting: requester.data.viewAs.mode === "act" } : null,
    },
  };
}
