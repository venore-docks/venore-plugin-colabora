import { describe, expect, it } from "vitest";
import { pickReaders } from "./tv-readers";
import type { DirRole, DirUser } from "./team-rules";

const roles: DirRole[] = [
  { id: 1, name: "Agente", permissions: ["ticket.agent"], groupAccess: {} },
  { id: 2, name: "Gestor", permissions: ["ticket.agent", "report"], groupAccess: {} },
];
const user = (id: number, roleIds: number[], groupAccess: Record<string, string[]>, extra: Partial<DirUser> = {}): DirUser => ({
  id,
  name: `U${id}`,
  email: `u${id}@x.com`,
  active: true,
  roleIds,
  groupAccess,
  ...extra,
});

describe("pickReaders", () => {
  it("escolhe o gestor que cobre mais setores", () => {
    const users = [user(1, [2], { "10": ["full"] }), user(2, [2], { "10": ["full"], "11": ["change"], "12": ["full"] })];
    const { readers, uncovered } = pickReaders([10, 11, 12], users, roles);
    expect(readers.map((r) => r.user.id)).toEqual([2]);
    expect(readers[0].groupIds).toEqual([10, 11, 12]);
    expect(uncovered).toEqual([]);
  });

  it("completa com outros gestores e aponta o setor sem ninguém", () => {
    const users = [user(1, [2], { "10": ["full"] }), user(2, [2], { "11": ["change"] })];
    const { readers, uncovered } = pickReaders([10, 11, 12], users, roles);
    expect(readers.map((r) => r.user.id).sort()).toEqual([1, 2]);
    expect(uncovered).toEqual([12]);
  });

  it("ignora inativo, sem e-mail e quem só lê o grupo", () => {
    const users = [user(1, [2], { "10": ["full"] }, { active: false }), user(2, [2], { "10": ["full"] }, { email: null }), user(3, [2], { "10": ["read"] })];
    expect(pickReaders([10], users, roles)).toEqual({ readers: [], uncovered: [10] });
  });

  it("empate: gestor (papel com report) ganha de agente com acesso ao grupo", () => {
    const users = [user(1, [1], { "10": ["full"] }), user(2, [2], { "10": ["full"] })];
    expect(pickReaders([10], users, roles).readers[0].user.id).toBe(2);
  });

  it("acesso vindo do papel também vale", () => {
    const withRole: DirRole[] = [...roles, { id: 3, name: "Setor 10", permissions: [], groupAccess: { "10": ["full"] } }];
    expect(pickReaders([10], [user(5, [2, 3], {})], withRole).readers.map((r) => r.user.id)).toEqual([5]);
  });
});
