import type { OperationResult } from "@venore/plugin-sdk";
import { authorizeActor } from "@venore/plugin-sdk/rbac";
import { COLABORA_PERMISSIONS } from "../../shared/permissions";
import { createScreen, disconnectDevices, listScreens, removeScreen, renewPin, updateScreen } from "./service";
import type { TvDoneResult, TvPinOutcome, TvScreenInput, TvScreensResult } from "./types";

// Só quem administra o Colabora (settings.manage) mexe nas telas de TV.
async function authorizeManager(): Promise<OperationResult<string>> {
  const authz = await authorizeActor(COLABORA_PERMISSIONS.settingsManage);
  if (!authz.authorized) return { success: false, error: authz.error };
  return { success: true, data: authz.actorId };
}

export async function listTvScreensHandler(): Promise<TvScreensResult> {
  const actor = await authorizeManager();
  return actor.success ? listScreens() : actor;
}

export async function createTvScreenHandler(input: TvScreenInput): Promise<TvPinOutcome> {
  const actor = await authorizeManager();
  return actor.success ? createScreen(actor.data, input) : actor;
}

export async function updateTvScreenHandler(id: string, input: TvScreenInput): Promise<TvDoneResult> {
  const actor = await authorizeManager();
  return actor.success ? updateScreen(id, input) : actor;
}

export async function renewTvPinHandler(id: string): Promise<TvPinOutcome> {
  const actor = await authorizeManager();
  return actor.success ? renewPin(id) : actor;
}

export async function disconnectTvDevicesHandler(id: string): Promise<TvDoneResult> {
  const actor = await authorizeManager();
  return actor.success ? disconnectDevices(id) : actor;
}

export async function deleteTvScreenHandler(id: string): Promise<TvDoneResult> {
  const actor = await authorizeManager();
  return actor.success ? removeScreen(id) : actor;
}
