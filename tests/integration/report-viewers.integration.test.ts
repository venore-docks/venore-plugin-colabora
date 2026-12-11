// Flag "Relatório Geral" contra Postgres de verdade (PGlite): a migration aplica, dar a flag é idempotente e tirar funciona.
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { applyMigrations } from "./mocks";
import { deleteReportViewer, insertReportViewer, isReportViewer, listReportViewers } from "../../shared/report-viewers-store";

beforeAll(async () => {
  await applyMigrations(fileURLToPath(new URL("../../migrations", import.meta.url)));
});

describe("flag Relatório Geral", () => {
  it("dá a flag, reconhece quem tem e lista por e-mail", async () => {
    expect(await isReportViewer("u-1")).toBe(false);
    await insertReportViewer({ actorId: "u-1", email: "b@exemplo.com", name: "Bia", addedBy: "admin" });
    await insertReportViewer({ actorId: "u-2", email: "a@exemplo.com", name: null, addedBy: "admin" });
    expect(await isReportViewer("u-1")).toBe(true);
    expect((await listReportViewers()).map((row) => row.email)).toEqual(["a@exemplo.com", "b@exemplo.com"]);
  });

  it("dar de novo atualiza em vez de duplicar", async () => {
    await insertReportViewer({ actorId: "u-1", email: "bia@exemplo.com", name: "Bia Souza", addedBy: "outro" });
    const rows = (await listReportViewers()).filter((row) => row.actorId === "u-1");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: "bia@exemplo.com", name: "Bia Souza", addedBy: "admin" });
  });

  it("tirar a flag", async () => {
    await deleteReportViewer("u-1");
    expect(await isReportViewer("u-1")).toBe(false);
    expect(await isReportViewer("u-2")).toBe(true);
  });
});
