// Banco das telas de TV contra Postgres de verdade (PGlite): a migration aplica, o PIN renovado derruba os aparelhos,
// apagar a tela apaga as sessões e a sessão é achada só pelo hash do token.
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { applyMigrations } from "./mocks";
import {
  deleteTvScreen,
  deleteTvSessions,
  findTvSession,
  getTvScreen,
  insertTvScreen,
  insertTvSession,
  listTvScreens,
  replaceTvScreenPin,
  touchTvSession,
  updateTvScreen,
} from "../../shared/tv-store";

beforeAll(async () => {
  await applyMigrations(fileURLToPath(new URL("../../migrations", import.meta.url)));
});

const base = { ownerEmail: "gestor@exemplo.com", ownerActorId: "actor-1", pinSalt: "salt", pinHash: "hash" };

describe("telas de TV", () => {
  it("cria, edita e lista com a contagem de aparelhos", async () => {
    const screen = await insertTvScreen({ ...base, name: "Sala dos professores", groupIds: [3, 5] });
    expect(screen.groupIds).toEqual([3, 5]);
    expect(await updateTvScreen(screen.id, { name: "Sala 2", groupIds: [5] })).toBe(true);
    await insertTvSession({ screenId: screen.id, tokenHash: "t-a", userAgent: null });
    await insertTvSession({ screenId: screen.id, tokenHash: "t-b", userAgent: "TV" });
    const listed = (await listTvScreens()).find((row) => row.id === screen.id);
    expect(listed).toMatchObject({ name: "Sala 2", groupIds: [5], devices: 2 });
    expect(listed?.lastSeenAt).toBeInstanceOf(Date);
  });

  it("acha a sessão pelo hash do token, com a tela", async () => {
    const screen = await insertTvScreen({ ...base, name: "Recepção", groupIds: [1] });
    await insertTvSession({ screenId: screen.id, tokenHash: "t-find", userAgent: null });
    const found = await findTvSession("t-find");
    expect(found?.screen.id).toBe(screen.id);
    expect(await findTvSession("outro")).toBeNull();
  });

  it("PIN renovado troca o hash e derruba os aparelhos", async () => {
    const screen = await insertTvScreen({ ...base, name: "Renova", groupIds: [1] });
    await insertTvSession({ screenId: screen.id, tokenHash: "t-renew", userAgent: null });
    expect(await replaceTvScreenPin(screen.id, "salt2", "hash2")).toBe(true);
    expect(await findTvSession("t-renew")).toBeNull();
    expect((await getTvScreen(screen.id))?.pinHash).toBe("hash2");
    expect(await replaceTvScreenPin("inexistente-0000", "s", "h")).toBe(false);
  });

  it("desconectar apaga só as sessões; apagar a tela apaga tudo", async () => {
    const screen = await insertTvScreen({ ...base, name: "Apaga", groupIds: [1] });
    await insertTvSession({ screenId: screen.id, tokenHash: "t-del-1", userAgent: null });
    expect(await deleteTvSessions(screen.id)).toBe(1);
    expect(await getTvScreen(screen.id)).not.toBeNull();
    await insertTvSession({ screenId: screen.id, tokenHash: "t-del-2", userAgent: null });
    expect(await deleteTvScreen(screen.id)).toBe(true);
    expect(await findTvSession("t-del-2")).toBeNull();
  });

  it("o visto por último só anda a cada minuto", async () => {
    const screen = await insertTvScreen({ ...base, name: "Visto", groupIds: [1] });
    await insertTvSession({ screenId: screen.id, tokenHash: "t-seen", userAgent: null });
    const first = (await findTvSession("t-seen"))!.session;
    await touchTvSession(first.id, new Date(first.lastSeenAt.getTime() + 10_000));
    expect((await findTvSession("t-seen"))!.session.lastSeenAt.getTime()).toBe(first.lastSeenAt.getTime());
    await touchTvSession(first.id, new Date(first.lastSeenAt.getTime() + 120_000));
    expect((await findTvSession("t-seen"))!.session.lastSeenAt.getTime()).toBeGreaterThan(first.lastSeenAt.getTime());
  });
});
