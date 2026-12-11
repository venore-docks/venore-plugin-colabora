import type { OperationResult } from "@venore/plugin-sdk";
import { authorizeActor } from "@venore/plugin-sdk/rbac";
import { COLABORA_PERMISSIONS } from "../../shared/permissions";
import { addReportViewerById, addReportViewers, listReportAccess, removeReportViewer, saveReportReader, searchReportCandidates } from "./service";
import type { AddViewerResult, SearchCandidatesResult, AddViewersResult, RemoveViewerResult, ReportAccessResult, SaveReaderResult } from "./types";

// Só quem administra o Colabora (settings.manage) concede ou tira a flag Relatório Geral.
async function authorizeManager(): Promise<OperationResult<string>> {
  const authz = await authorizeActor(COLABORA_PERMISSIONS.settingsManage);
  if (!authz.authorized) return { success: false, error: authz.error };
  return { success: true, data: authz.actorId };
}

export async function listReportAccessHandler(): Promise<ReportAccessResult> {
  const actor = await authorizeManager();
  return actor.success ? listReportAccess() : actor;
}

export async function addReportViewersHandler(text: string): Promise<AddViewersResult> {
  const actor = await authorizeManager();
  return actor.success ? addReportViewers(actor.data, text) : actor;
}

export async function removeReportViewerHandler(viewerId: string): Promise<RemoveViewerResult> {
  const actor = await authorizeManager();
  return actor.success ? removeReportViewer(actor.data, viewerId) : actor;
}

export async function saveReportReaderHandler(email: string): Promise<SaveReaderResult> {
  const actor = await authorizeManager();
  return actor.success ? saveReportReader(actor.data, email) : actor;
}

export async function searchReportCandidatesHandler(query: string): Promise<SearchCandidatesResult> {
  const actor = await authorizeManager();
  return actor.success ? searchReportCandidates(query) : actor;
}

export async function addReportViewerHandler(userId: string): Promise<AddViewerResult> {
  const actor = await authorizeManager();
  return actor.success ? addReportViewerById(actor.data, userId) : actor;
}
