import { describe, expect, it } from "vitest";
import { APP_SURFACE, PORTAL_SURFACE } from "../../shared/routes";
import { navItemsFor } from "./nav";

const keys = (items: { key: string }[]) => items.map((item) => item.key);

describe("navItemsFor: aba Planner", () => {
  it("só aparece para a equipe com o Planner ativo", () => {
    expect(keys(navItemsFor(PORTAL_SURFACE, { isStaff: true, isSupervisor: false, hasPlanner: true }))).toEqual(["home", "assigned", "planner", "mine", "new"]);
    expect(keys(navItemsFor(PORTAL_SURFACE, { isStaff: true, isSupervisor: false }))).not.toContain("planner");
    expect(keys(navItemsFor(PORTAL_SURFACE, { isStaff: false, isSupervisor: false, hasPlanner: true }))).toEqual(["home", "mine", "new"]);
  });

  it("no app, o gestor fica com 5 abas: Planner entra e Novo sai", () => {
    expect(keys(navItemsFor(APP_SURFACE, { isStaff: true, isSupervisor: true, hasPlanner: true }))).toEqual(["home", "queue", "team", "assigned", "planner"]);
    expect(keys(navItemsFor(APP_SURFACE, { isStaff: true, isSupervisor: true }))).toEqual(["home", "queue", "team", "assigned", "new"]);
  });

  it("leva para a aba da superfície certa", () => {
    const portal = navItemsFor(PORTAL_SURFACE, { isStaff: true, isSupervisor: false, hasPlanner: true }).find((item) => item.key === "planner");
    const app = navItemsFor(APP_SURFACE, { isStaff: true, isSupervisor: false, hasPlanner: true }).find((item) => item.key === "planner");
    expect(portal?.href).toBe("/colabora/planner");
    expect(app?.href).toBe("/ext/colabora/app/planner");
  });
});
