import { describe, expect, it } from "vitest";
import { diffForPush, snapshotOf, startingSnapshot, ticketIdOfWrite, type PushArticle, type PushSnapshot, type PushTicket } from "./push-diff";

const CUSTOMER = 50;
const AGENT = 7;
const MANAGER = 9;
const ticket = (patch: Partial<PushTicket> = {}): PushTicket => ({
  id: 10,
  number: "1010",
  title: "Impressora",
  stateName: "Em andamento",
  ownerId: AGENT,
  customerId: CUSTOMER,
  updatedById: MANAGER,
  ...patch,
});
const before: PushSnapshot = { stateName: "Em andamento", ownerId: AGENT, lastArticleId: 3 };
const article = (id: number, createdById: number, internal = false, text = `texto ${id}`): PushArticle => ({ id, createdById, internal, text });

describe("diffForPush", () => {
  it("sem retrato anterior não avisa", () => {
    expect(diffForPush(null, ticket(), [article(4, AGENT)])).toEqual([]);
  });

  it("mudança de estado avisa o solicitante, com título por etapa", () => {
    const [message] = diffForPush(before, ticket({ stateName: "Concluído" }), []);
    expect(message).toMatchObject({ recipientId: CUSTOMER, kind: "state", title: "Chamado #1010 concluído: confirme se ficou resolvido", body: "Impressora" });
    expect(diffForPush(before, ticket({ stateName: "Em pausa" }), [])[0].title).toBe("Chamado #1010: Em pausa");
  });

  it("estado mudado pelo próprio solicitante (gatilho da decisão) não avisa ele", () => {
    expect(diffForPush(before, ticket({ stateName: "Finalizado", updatedById: CUSTOMER }), []).some((m) => m.recipientId === CUSTOMER)).toBe(false);
  });

  it("atribuição avisa o novo responsável, nunca quem se atribuiu nem a fila", () => {
    expect(diffForPush({ ...before, ownerId: 1 }, ticket(), []).filter((m) => m.recipientId === AGENT)).toEqual([expect.objectContaining({ kind: "assigned" })]);
    expect(diffForPush({ ...before, ownerId: 1 }, ticket({ updatedById: AGENT }), []).some((m) => m.recipientId === AGENT)).toBe(false);
    expect(diffForPush(before, ticket({ ownerId: 1 }), []).map((m) => m.kind)).toEqual(["unassigned"]);
  });

  it("artigos novos: resposta pública ao solicitante, resposta do solicitante e nota interna ao responsável", () => {
    const messages = diffForPush(before, ticket(), [article(3, AGENT), article(4, AGENT), article(5, CUSTOMER), article(6, MANAGER, true)]);
    expect(messages.map((message) => [message.recipientId, message.kind])).toEqual([
      [CUSTOMER, "reply"],
      [AGENT, "customer_reply"],
      [AGENT, "internal_note"],
    ]);
  });

  it("nota interna do próprio responsável e resposta do responsável que é o solicitante não avisam", () => {
    expect(diffForPush(before, ticket(), [article(4, AGENT, true)])).toEqual([]);
    expect(diffForPush({ ...before, ownerId: CUSTOMER }, ticket({ ownerId: CUSTOMER }), [article(4, CUSTOMER)])).toEqual([]);
  });

  it("várias respostas seguidas viram um aviso com o texto da última, resumido", () => {
    const long = "a".repeat(300);
    const messages = diffForPush(before, ticket(), [article(4, AGENT), article(5, AGENT, false, long)]);
    expect(messages).toHaveLength(1);
    expect(messages[0].body).toBe(`Impressora
${"a".repeat(139)}…`);
  });
});

describe("ticketIdOfWrite", () => {
  it("acha o chamado de PUT tickets/:id, POST ticket_articles e POST tickets", () => {
    expect(ticketIdOfWrite({ path: "tickets/12", body: {}, data: {} })).toBe(12);
    expect(ticketIdOfWrite({ path: "/ticket_articles", body: { ticket_id: 13 }, data: null })).toBe(13);
    expect(ticketIdOfWrite({ path: "ticket_articles", body: {}, data: { ticket_id: "14" } })).toBe(14);
    expect(ticketIdOfWrite({ path: "tickets", body: {}, data: { id: 15 } })).toBe(15);
    expect(ticketIdOfWrite({ path: "tags/add", body: { o_id: 16 }, data: null })).toBeNull();
  });
});

describe("retratos", () => {
  it("chamado recém-aberto parte de 'sem responsável, só o 1º artigo'; antigo não tem partida", () => {
    expect(startingSnapshot(true, [article(8, CUSTOMER), article(9, AGENT)])).toEqual({ stateName: null, ownerId: 1, lastArticleId: 8 });
    expect(startingSnapshot(false, [article(8, CUSTOMER)])).toBeNull();
  });

  it("o novo retrato guarda o maior artigo visto", () => {
    expect(snapshotOf(ticket(), [article(4, AGENT), article(9, AGENT)], before)).toEqual({ stateName: "Em andamento", ownerId: AGENT, lastArticleId: 9, groupId: null });
    expect(snapshotOf(ticket({ groupId: 6 }), [], before).groupId).toBe(6);
    expect(snapshotOf(ticket(), [], { ...before, groupId: 4 }).groupId).toBe(4);
    expect(snapshotOf(ticket(), [], before).lastArticleId).toBe(3);
  });

  it("responsável é avisado de mudança de estado feita por outra pessoa, não da própria", () => {
    expect(diffForPush(before, ticket({ stateName: "Em pausa" }), [])).toEqual(
      expect.arrayContaining([expect.objectContaining({ recipientId: AGENT, kind: "owner_state" })]),
    );
    expect(diffForPush(before, ticket({ stateName: "Em pausa", updatedById: AGENT }), []).some((m) => m.recipientId === AGENT)).toBe(false);
  });

  it("solicitante é avisado quando o responsável muda", () => {
    const messages = diffForPush({ ...before, ownerId: 1 }, ticket(), []);
    expect(messages).toEqual(expect.arrayContaining([expect.objectContaining({ recipientId: CUSTOMER, kind: "owner_changed" })]));
  });

  it("chamado que entra na fila avisa os gestores, menos quem agiu", () => {
    const queued = diffForPush({ ...before, stateName: null, ownerId: 1 }, ticket({ stateName: "Novo", ownerId: 1, updatedById: CUSTOMER }), [], [MANAGER, 11, CUSTOMER]);
    expect(queued.filter((m) => m.kind === "queue").map((m) => m.recipientId)).toEqual([MANAGER, 11]);
    expect(diffForPush(before, ticket({ stateName: "Em pausa" }), [], [MANAGER]).some((m) => m.kind === "queue")).toBe(false);
  });

  it("chamado transferido para outro setor avisa os gestores de lá, mesmo já estando em Novo", () => {
    const fromTech: PushSnapshot = { stateName: "Novo", ownerId: 1, lastArticleId: 3, groupId: 4 };
    const moved = diffForPush(fromTech, ticket({ stateName: "Novo", ownerId: 1, groupId: 6, updatedById: AGENT }), [], [MANAGER, AGENT]);
    expect(moved.filter((m) => m.kind === "queue")).toEqual([expect.objectContaining({ recipientId: MANAGER, title: "Chamado #1010 transferido para o seu setor" })]);
    // Mesmo setor, ou retrato antigo sem setor: em Novo parado, nada de novo na fila.
    expect(diffForPush({ ...fromTech, groupId: 6 }, ticket({ stateName: "Novo", ownerId: 1, groupId: 6 }), [], [MANAGER]).some((m) => m.kind === "queue")).toBe(false);
    expect(diffForPush({ ...fromTech, groupId: null }, ticket({ stateName: "Novo", ownerId: 1, groupId: 6 }), [], [MANAGER]).some((m) => m.kind === "queue")).toBe(false);
    // Transferido em atendimento: sai do responsável e entra em Novo no destino.
    const fromWork = diffForPush({ ...before, groupId: 4 }, ticket({ stateName: "Novo", ownerId: 1, groupId: 6 }), [], [11]);
    expect(fromWork.find((m) => m.kind === "queue")).toMatchObject({ recipientId: 11, title: "Chamado #1010 transferido para o seu setor" });
    expect(fromWork.some((m) => m.recipientId === AGENT && m.kind === "unassigned")).toBe(true);
  });
});

describe("avisos por situação (v1.32.0)", () => {
  it("quem perdeu o chamado é avisado, menos se foi ele quem mexeu", () => {
    const moved = diffForPush({ ...before, ownerId: AGENT }, ticket({ ownerId: 12, updatedById: MANAGER }), []);
    expect(moved.filter((m) => m.recipientId === AGENT)).toEqual([expect.objectContaining({ kind: "unassigned" })]);
    expect(diffForPush({ ...before, ownerId: AGENT }, ticket({ ownerId: 12, updatedById: AGENT }), []).some((m) => m.kind === "unassigned")).toBe(false);
  });
});
