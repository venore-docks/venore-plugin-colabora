import { formatGroupName } from "../../shared/format";
import { resolveRequester } from "../../shared/requester";
import { failure } from "../../shared/results";
import { loadSchema } from "../../shared/schema";
import { readersForGroups } from "../../shared/tv-reading";
import { generateUniquePin, makePinRecord } from "../../shared/tv-auth";
import { deleteTvScreen, deleteTvSessions, getTvScreen, insertTvScreen, listTvScreens, replaceTvScreenPin, updateTvScreen } from "../../shared/tv-store";
import type { TvDoneResult, TvGroupOption, TvPinOutcome, TvScreenInput, TvScreensResult } from "./types";

// Telas de TV: criadas só por quem administra o Colabora (settings.manage), para QUALQUER setor. Os chamados são lidos em
// nome de gestores dos setores da tela (features/get-tv-board: readersForGroups); aqui o admin só escolhe os setores e
// repassa o link e o PIN aos administradores de setor. `ownerEmail` é só registro de quem criou.

async function allGroupOptions(): Promise<TvGroupOption[]> {
  const schema = await loadSchema();
  if (!schema.success) return [];
  return schema.data.groups
    .filter((group) => group.active)
    .map((group) => ({ id: group.id, name: formatGroupName(group.name) }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export async function listScreens(): Promise<TvScreensResult> {
  const [screens, options] = await Promise.all([listTvScreens(), allGroupOptions()]);
  const views = await Promise.all(
    screens.map(async (screen) => ({
      id: screen.id,
      name: screen.name,
      groupIds: screen.groupIds,
      ownerEmail: screen.ownerEmail,
      devices: screen.devices,
      lastSeenAt: screen.lastSeenAt?.toISOString() ?? null,
      createdAt: screen.createdAt.toISOString(),
      pinChangedAt: screen.pinChangedAt.toISOString(),
      // Setores sem gestor ativo no Zammad: a TV não mostra os chamados deles.
      uncovered: (await readersForGroups(screen.groupIds)).uncovered,
    })),
  );
  return { success: true, data: { screens: views, groupOptions: options, blocked: options.length === 0 ? "Não foi possível ler os setores do Zammad agora." : null } };
}

function cleanInput(input: TvScreenInput, allowed: Set<number>): { name: string; groupIds: number[] } | string {
  const name = input.name.trim().slice(0, 80);
  if (!name) return "Dê um nome à tela (ex.: Sala dos professores).";
  const groupIds = [...new Set(input.groupIds)].filter((id) => Number.isInteger(id) && allowed.has(id)).sort((a, b) => a - b);
  if (groupIds.length === 0) return "Escolha pelo menos um setor.";
  return { name, groupIds };
}

export async function createScreen(actorId: string, input: TvScreenInput): Promise<TvPinOutcome> {
  const options = await allGroupOptions();
  if (options.length === 0) return failure("tv_blocked", "Não foi possível ler os setores do Zammad agora.");
  const clean = cleanInput(input, new Set(options.map((option) => option.id)));
  if (typeof clean === "string") return failure("invalid_input", clean);
  const resolved = await resolveRequester();
  const pin = await generateUniquePin();
  const screen = await insertTvScreen({ ...clean, ownerEmail: resolved.success ? resolved.data.email : "", ownerActorId: actorId, ...makePinRecord(pin) });
  return { success: true, data: { id: screen.id, pin } };
}

export async function updateScreen(id: string, input: TvScreenInput): Promise<TvDoneResult> {
  const screen = await getTvScreen(id);
  if (!screen) return failure("tv_not_found", "Tela não encontrada.");
  const options = await allGroupOptions();
  const clean = cleanInput(input, new Set([...options.map((option) => option.id), ...screen.groupIds]));
  if (typeof clean === "string") return failure("invalid_input", clean);
  await updateTvScreen(id, clean);
  return { success: true, data: undefined };
}

export async function renewPin(id: string): Promise<TvPinOutcome> {
  if (!(await getTvScreen(id))) return failure("tv_not_found", "Tela não encontrada.");
  const pin = await generateUniquePin();
  const { pinSalt, pinHash } = makePinRecord(pin);
  await replaceTvScreenPin(id, pinSalt, pinHash);
  return { success: true, data: { id, pin } };
}

export async function disconnectDevices(id: string): Promise<TvDoneResult> {
  if (!(await getTvScreen(id))) return failure("tv_not_found", "Tela não encontrada.");
  await deleteTvSessions(id);
  return { success: true, data: undefined };
}

export async function removeScreen(id: string): Promise<TvDoneResult> {
  if (!(await deleteTvScreen(id))) return failure("tv_not_found", "Tela não encontrada.");
  return { success: true, data: undefined };
}
