import type { OperationResult } from "@venore/plugin-sdk";
import { staffRoleFor, teamFor } from "../../shared/directory";
import { formatGroupName } from "../../shared/format";
import { resolveRequester, type Requester } from "../../shared/requester";
import { failure } from "../../shared/results";
import { loadSchema } from "../../shared/schema";
import { generateUniquePin, makePinRecord } from "../../shared/tv-auth";
import { deleteTvScreen, deleteTvSessions, getTvScreen, insertTvScreen, listTvScreens, replaceTvScreenPin, updateTvScreen } from "../../shared/tv-store";
import type { TvDoneResult, TvGroupOption, TvPinOutcome, TvScreenInput, TvScreensResult } from "./types";

// Telas de TV (v1.39.0): criadas por quem administra o Colabora. O quadro é lido em nome de QUEM CRIA a tela (o Zammad só
// devolve o que a pessoa enxerga), por isso ela precisa ser gestor/admin no Zammad e só escolhe setores que atende.

async function groupOptionsFor(requester: Requester): Promise<TvGroupOption[]> {
  const [team, schema] = await Promise.all([teamFor(requester), loadSchema()]);
  if (!schema.success) return [];
  const mine = new Set(team.groupIds);
  return schema.data.groups
    .filter((group) => group.active && mine.has(group.id))
    .map((group) => ({ id: group.id, name: formatGroupName(group.name) }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

async function creator(): Promise<{ requester: Requester; options: TvGroupOption[]; blocked: string | null } | { error: OperationResult<never> }> {
  const resolved = await resolveRequester();
  if (!resolved.success) return { error: resolved };
  const requester = resolved.data;
  if (requester.viewAs) return { requester, options: [], blocked: "Saia do modo Ver como para criar telas de TV." };
  const role = await staffRoleFor(requester);
  if (role !== "manager" && role !== "admin") return { requester, options: [], blocked: "Sua conta não é de gestor no Zammad, então a TV não teria o que ler. Use uma conta de gestor." };
  const options = await groupOptionsFor(requester);
  return { requester, options, blocked: options.length === 0 ? "Sua conta não atende nenhum setor no Zammad." : null };
}

export async function listScreens(): Promise<TvScreensResult> {
  const who = await creator();
  if ("error" in who) return who.error;
  const screens = await listTvScreens();
  return {
    success: true,
    data: {
      screens: screens.map((screen) => ({
        id: screen.id,
        name: screen.name,
        groupIds: screen.groupIds,
        ownerEmail: screen.ownerEmail,
        devices: screen.devices,
        lastSeenAt: screen.lastSeenAt?.toISOString() ?? null,
        createdAt: screen.createdAt.toISOString(),
        pinChangedAt: screen.pinChangedAt.toISOString(),
      })),
      groupOptions: who.options,
      blocked: who.blocked,
    },
  };
}

function cleanInput(input: TvScreenInput, allowed: Set<number>): { name: string; groupIds: number[] } | string {
  const name = input.name.trim().slice(0, 80);
  if (!name) return "Dê um nome à tela (ex.: Sala dos professores).";
  const groupIds = [...new Set(input.groupIds)].filter((id) => Number.isInteger(id) && allowed.has(id)).sort((a, b) => a - b);
  if (groupIds.length === 0) return "Escolha pelo menos um setor.";
  return { name, groupIds };
}

export async function createScreen(input: TvScreenInput): Promise<TvPinOutcome> {
  const who = await creator();
  if ("error" in who) return who.error;
  if (who.blocked) return failure("tv_blocked", who.blocked);
  const clean = cleanInput(input, new Set(who.options.map((option) => option.id)));
  if (typeof clean === "string") return failure("invalid_input", clean);
  const pin = await generateUniquePin();
  const screen = await insertTvScreen({ ...clean, ownerEmail: who.requester.email, ownerActorId: who.requester.actorId, ...makePinRecord(pin) });
  return { success: true, data: { id: screen.id, pin } };
}

export async function updateScreen(id: string, input: TvScreenInput): Promise<TvDoneResult> {
  const who = await creator();
  if ("error" in who) return who.error;
  const screen = await getTvScreen(id);
  if (!screen) return failure("tv_not_found", "Tela não encontrada.");
  // Quem edita pode manter setores que a tela já tinha mesmo sem atendê-los; só não acrescenta os que não atende.
  const allowed = new Set([...who.options.map((option) => option.id), ...screen.groupIds]);
  const clean = cleanInput(input, allowed);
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
