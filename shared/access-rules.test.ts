import { describe, expect, it } from "vitest";
import { canAllocate, canCommentTicket, canEditTicket, canSeeQueue, canSetEstimate, canSetPriority, canWorkTicket, isSupervisor, isUnassigned, repliesAsRequester, staffRoleOf, viewerMode, type StaffRole } from "./access-rules";

const base = { customerId: 10, ownerId: 20, meId: 99, role: "customer" as StaffRole, asAgent: true };

describe("staffRoleOf (papéis reais do Zammad da FEM)", () => {
  const CLIENTES = ["ticket.customer", "user_preferences.appearance"];
  const AGENTE_MARKETING = ["ticket.agent"];
  const GESTOR_MARKETING = ["report", "ticket.agent"];
  const ADMIN = ["admin", "knowledge_base.editor", "report", "ticket.agent", "ticket.customer"];

  it("cliente, agente, gestor e admin", () => {
    expect(staffRoleOf([CLIENTES])).toBe("customer");
    expect(staffRoleOf([CLIENTES, AGENTE_MARKETING])).toBe("agent");
    expect(staffRoleOf([CLIENTES, AGENTE_MARKETING, GESTOR_MARKETING])).toBe("manager");
    expect(staffRoleOf([CLIENTES, ADMIN])).toBe("admin");
    expect(staffRoleOf([])).toBe("customer");
  });

  it("função \"<Setor> - Administrador\" (sem report) é gestor; \"- Agente\" continua agente", () => {
    expect(staffRoleOf([CLIENTES, AGENTE_MARKETING], ["Padrão - Cliente", "Manutenção - Administrador"])).toBe("manager");
    expect(staffRoleOf([CLIENTES, AGENTE_MARKETING], ["Manutenção - Agente"])).toBe("agent");
    // Nome de gestor sem ticket.agent não basta.
    expect(staffRoleOf([CLIENTES], ["Manutenção - Administrador"])).toBe("customer");
  });

  it("`report` sozinho (sem ticket.agent) não faz ninguém gestor", () => {
    expect(staffRoleOf([["report"]])).toBe("customer");
  });
});

describe("prioridade", () => {
  it("só o gestor/admin muda; o agente não, nem o solicitante", () => {
    expect(canSetPriority("agent", "manager")).toBe(true);
    expect(canSetPriority("agent", "admin")).toBe(true);
    expect(canSetPriority("agent", "agent")).toBe(false);
    expect(canSetPriority("customer", "manager")).toBe(false);
  });
});

describe("comentar e tempo previsto", () => {
  it("gestor comenta nos chamados dos agentes dele; agente só no que está com ele", () => {
    expect(canCommentTicket("agent", "manager", 77, 20)).toBe(true);
    expect(canCommentTicket("agent", "agent", 20, 20)).toBe(true);
    expect(canCommentTicket("agent", "agent", 77, 20)).toBe(false);
    expect(canCommentTicket("customer", "manager", 77, 20)).toBe(false);
  });

  it("só o gestor/admin define o tempo previsto", () => {
    expect(canSetEstimate("agent", "manager")).toBe(true);
    expect(canSetEstimate("agent", "admin")).toBe(true);
    expect(canSetEstimate("agent", "agent")).toBe(false);
    expect(canSetEstimate("customer", "manager")).toBe(false);
  });
});

describe("viewerMode", () => {
  it("gestor ou admin que abriu o chamado e não é o responsável é só o solicitante nele", () => {
    for (const role of ["manager", "admin"] as StaffRole[]) {
      const own = { ...base, customerId: 30, meId: 30, role };
      expect(viewerMode(own)).toBe("customer");
      expect(viewerMode({ ...own, ownerId: null })).toBe("customer");
      expect(viewerMode({ ...own, ownerId: 1 })).toBe("customer");
      // Se o chamado está COM ele, atende normalmente.
      expect(viewerMode({ ...own, ownerId: 30 })).toBe("agent");
    }
  });

  it("gestor ou admin no PRÓPRIO setor mantém os controles ao abrir o chamado; no de outro setor, não", () => {
    for (const role of ["manager", "admin"] as StaffRole[]) {
      const own = { ...base, customerId: 30, meId: 30, role };
      expect(viewerMode({ ...own, managesGroup: true })).toBe("agent");
      expect(viewerMode({ ...own, ownerId: 1, managesGroup: true })).toBe("agent");
      expect(viewerMode({ ...own, managesGroup: false })).toBe("customer");
    }
    // Agente comum não ganha a fila por atender o setor: só o que está com ele.
    const agent = { ...base, customerId: 30, meId: 30, role: "agent" as StaffRole };
    expect(viewerMode({ ...agent, managesGroup: true })).toBe("customer");
  });

  it("gestor de um chamado aberto por outra pessoa continua supervisionando", () => {
    expect(viewerMode({ ...base, meId: 50, role: "manager" })).toBe("agent");
    expect(viewerMode({ ...base, meId: 50, role: "admin", ownerId: 1 })).toBe("agent");
  });

  it("solicitante vê o próprio chamado; chamado alheio não aparece", () => {
    expect(viewerMode({ ...base, meId: 10 })).toBe("customer");
    expect(viewerMode({ ...base })).toBeNull();
  });

  it("colaborador comum nunca vira agente, mesmo pedindo a visão de agente", () => {
    expect(viewerMode({ ...base, meId: 20 })).toBeNull();
  });

  it("agente: só o que está com ele — NÃO vê a fila nem o chamado de outro agente", () => {
    const agent = { ...base, meId: 20, role: "agent" as StaffRole };
    expect(viewerMode(agent)).toBe("agent");
    expect(viewerMode({ ...agent, ownerId: 1 })).toBeNull();
    expect(viewerMode({ ...agent, ownerId: null })).toBeNull();
    expect(viewerMode({ ...agent, ownerId: 77 })).toBeNull();
  });

  it("gestor e admin: veem fila e chamados de qualquer agente (o Zammad já restringe aos grupos)", () => {
    for (const role of ["manager", "admin"] as StaffRole[]) {
      const sup = { ...base, meId: 50, role };
      expect(viewerMode(sup)).toBe("agent");
      expect(viewerMode({ ...sup, ownerId: 1 })).toBe("agent");
    }
  });

  it("no portal comum (sem asAgent) ninguém tem visão de agente", () => {
    expect(viewerMode({ ...base, meId: 50, role: "admin", asAgent: false })).toBeNull();
    expect(viewerMode({ ...base, meId: 10, role: "admin", asAgent: false })).toBe("customer");
  });

  it("agente que também é o solicitante: com o chamado dele tem controles de agente; em chamado de outro agente, só a visão de solicitante", () => {
    const self = { ...base, customerId: 20, meId: 20, role: "agent" as StaffRole };
    expect(viewerMode(self)).toBe("agent");
    expect(viewerMode({ ...self, ownerId: 77 })).toBe("customer");
  });
});

describe("o que cada papel pode fazer no chamado", () => {
  it("só o agente com o chamado responde; gestor supervisiona mas só responde o que é dele", () => {
    expect(canWorkTicket("agent", 20, 20)).toBe(true);
    expect(canWorkTicket("agent", 1, 20)).toBe(false);
    expect(canWorkTicket("agent", 77, 20)).toBe(false);
    expect(canWorkTicket("customer", 20, 20)).toBe(false);
  });

  it("alocar é só de gestor/admin", () => {
    expect(canAllocate("agent", "agent")).toBe(false);
    expect(canAllocate("agent", "manager")).toBe(true);
    expect(canAllocate("agent", "admin")).toBe(true);
    expect(canAllocate("customer", "admin")).toBe(false);
  });

  it("estado/prioridade: agente só no dele; gestor também no da equipe", () => {
    expect(canEditTicket("agent", "agent", 20, 20)).toBe(true);
    expect(canEditTicket("agent", "agent", 77, 20)).toBe(false);
    expect(canEditTicket("agent", "manager", 77, 20)).toBe(true);
  });

  it("fila: só supervisores", () => {
    expect(["customer", "agent", "manager", "admin"].map((role) => canSeeQueue(role as StaffRole))).toEqual([false, false, true, true]);
    expect(isSupervisor("manager")).toBe(true);
  });

  it("sem responsável = id 1, nulo ou 0", () => {
    expect([1, null, undefined, 0].map(isUnassigned)).toEqual([true, true, true, true]);
    expect(isUnassigned(5)).toBe(false);
  });
});

describe("repliesAsRequester", () => {
  it("quem abriu e não atende responde como solicitante, mesmo gestor do setor", () => {
    expect(repliesAsRequester(93, 94, 93)).toBe(true);
    expect(repliesAsRequester(93, 1, 93)).toBe(true);
    expect(repliesAsRequester(93, null, 93)).toBe(true);
  });
  it("o responsável e quem não abriu o chamado respondem como equipe", () => {
    expect(repliesAsRequester(93, 93, 93)).toBe(false);
    expect(repliesAsRequester(93, 94, 94)).toBe(false);
    expect(repliesAsRequester(93, 94, 20)).toBe(false);
  });
});

describe("capStaffRole (ver só com meu papel)", () => {
  it("só restringe, nunca amplia", async () => {
    const { capStaffRole } = await import("./access-rules");
    expect(capStaffRole("admin", null)).toBe("admin");
    expect(capStaffRole("admin", "manager")).toBe("manager");
    expect(capStaffRole("admin", "agent")).toBe("agent");
    expect(capStaffRole("manager", "agent")).toBe("agent");
    expect(capStaffRole("agent", "manager")).toBe("agent");
    expect(capStaffRole("customer", "agent")).toBe("customer");
  });
});
