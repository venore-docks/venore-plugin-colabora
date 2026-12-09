import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ZammadExpandedTicket } from "../../contracts/zammad";
import type { Requester } from "../../shared/requester";

// A fila do gestor com o Zammad simulado: a aba "Em aberto" (todas as etapas abertas, até 10 linhas por etapa, sem
// tags), as abas de etapa (com tags) e o que só é buscado quando a aba precisa (encerrados).

const searchTicketsByOwner = vi.fn();
const searchOpenTicketsByOwner = vi.fn();
const loadTicketTags = vi.fn();
vi.mock("../../shared/ticket-search", () => ({
  searchTicketsByOwner: (...args: unknown[]) => searchTicketsByOwner(...args),
  searchOpenTicketsByOwner: (...args: unknown[]) => searchOpenTicketsByOwner(...args),
  searchTestTicketIds: async () => ({ success: true, data: testIds }),
}));
let testIds: number[] = [];
let testRules: Record<string, unknown> = {};
vi.mock("../../shared/test-rules", async () => {
  const { DEFAULT_TEST_RULES } = await import("../../shared/test-tickets");
  return { readTestRules: async () => ({ ...DEFAULT_TEST_RULES, ...testRules }) };
});
const listIntervalsByGroups = vi.fn(async () => [] as unknown[]);
const pendingHistory = vi.fn(async () => [] as unknown[]);
vi.mock("../../shared/ticket-store", () => ({ listIntervalsByGroups: (...args: unknown[]) => listIntervalsByGroups(...(args as [])) }));
vi.mock("../../shared/timer-sync", () => ({ pendingHistory: (...args: unknown[]) => pendingHistory(...(args as [])) }));
vi.mock("../../shared/calendar", async () => ({ loadBusinessCalendar: async () => (await import("../../shared/business-hours")).FALLBACK_CALENDAR }));
vi.mock("../../shared/ticket-tags", () => ({ loadTicketTags: (...args: unknown[]) => loadTicketTags(...args) }));
vi.mock("../../shared/directory", () => ({
  teamFor: async () => ({ groupIds: [1, 2, 3], members: [{ id: 5, name: "Ana Agente" }], memberGroups: {} }),
  assigneesFor: async () => [{ id: 5, name: "Ana Agente" }],
}));
vi.mock("../../shared/people", () => ({
  getPeople: async (ids: number[]) => new Map(ids.map((id) => [id, { id, email: null, name: `Pessoa ${id}` }])),
}));
vi.mock("../../shared/own-ticket", () => ({
  loadAgentOptions: async () => ({
    success: true,
    data: { states: [{ id: 1, name: "Novo" }, { id: 2, name: "Autorizado" }, { id: 3, name: "Atribuído" }], priorities: [] },
  }),
}));

const { getQueueBoard, getManagerDashboard } = await import("./service");
const { clearManagerSnapshots } = await import("../../shared/manager-snapshot");

const requester = { actorId: "a1", email: "gestor@exemplo.org", zammadUser: { id: 3, role_ids: [] } } as unknown as Requester;
const NOW = "2026-11-20T12:00:00.000Z";

let nextId = 100;
function ticket(state: string, ownerId: number, groupId = 1, createdAt = NOW): ZammadExpandedTicket {
  const id = (nextId += 1);
  return {
    id,
    number: String(id),
    title: `Chamado ${id}`,
    group: groupId === 1 ? "Tecnologia" : "Marketing",
    group_id: groupId,
    state,
    state_id: 1,
    priority_id: 2,
    priority: "2 normal",
    owner_id: ownerId,
    customer_id: 9,
    created_at: createdAt,
    updated_at: createdAt,
  } as ZammadExpandedTicket;
}

const closedNames = new Set(["Finalizado"]);

function setup(unassigned: ZammadExpandedTicket[], member: ZammadExpandedTicket[]) {
  searchTicketsByOwner.mockImplementation(async (_requester: unknown, ownerId: number) => ({
    success: true,
    data: ownerId === 1 ? unassigned : member,
  }));
  searchOpenTicketsByOwner.mockImplementation(async (_requester: unknown, ownerId: number) => ({
    success: true,
    data: (ownerId === 1 ? unassigned : member).filter((item) => !closedNames.has(item.state)),
  }));
  loadTicketTags.mockImplementation(async () => new Map());
}

beforeEach(() => {
  searchTicketsByOwner.mockReset();
  searchOpenTicketsByOwner.mockReset();
  loadTicketTags.mockReset();
  clearManagerSnapshots();
  nextId = 100;
  testIds = [];
  testRules = {};
  listIntervalsByGroups.mockReset();
  listIntervalsByGroups.mockImplementation(async () => []);
});

function interval(ticketId: number, stateName: string, startedAt: Date, endedAt: Date | null = null) {
  return { id: `i${ticketId}${stateName}`, ticketId, stateId: 1, stateName, groupId: 1, agentId: null, startedAt, endedAt, motivoPausa: null, notaPlugin: null, corridoS: null, uteisS: null };
}

describe("fila do gestor — Em aberto", () => {
  it("é a aba padrão: todas as etapas abertas (Não autorizado e Concluído incluídos), Finalizado não", async () => {
    setup(
      [ticket("Novo", 1), ticket("Não autorizado", 1), ticket("Finalizado", 1)],
      [ticket("Atribuído", 5), ticket("Em andamento", 5), ticket("Concluído", 5)],
    );
    const result = await getQueueBoard(requester);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.bucket).toBe("abertos");
    expect(result.data.counts).toMatchObject({ abertos: 5, novo: 1, nao_autorizado: 1, atribuido: 1, andamento: 1, concluido: 1 });
    expect(result.data.items.map((row) => row.bucket).sort()).toEqual(["andamento", "atribuido", "concluido", "nao_autorizado", "novo"]);
  });

  it("até 10 linhas por etapa, mas o total da etapa é o real", async () => {
    setup(
      Array.from({ length: 12 }, () => ticket("Novo", 1)),
      [],
    );
    const result = await getQueueBoard(requester);
    if (!result.success) throw new Error("falhou");
    expect(result.data.items).toHaveLength(10);
    expect(result.data.filteredCounts.novo).toBe(12);
    expect(result.data.counts.abertos).toBe(12);
  });

  it("sem tags (uma leitura por chamado) e uma busca por responsável", async () => {
    setup([ticket("Novo", 1)], [ticket("Em andamento", 5)]);
    await getQueueBoard(requester);
    expect(loadTicketTags).not.toHaveBeenCalled();
    // sem responsável + o agente (a mesma busca traz abertos e encerrados)
    expect(searchTicketsByOwner).toHaveBeenCalledTimes(2);
    expect(searchOpenTicketsByOwner).not.toHaveBeenCalled();
  });

  it("o filtro de setor muda as linhas e os totais das etapas, mas não os números das abas", async () => {
    setup([ticket("Novo", 1, 1), ticket("Novo", 1, 2), ticket("Novo", 1, 2)], []);
    const result = await getQueueBoard(requester, { groupId: 2 });
    if (!result.success) throw new Error("falhou");
    expect(result.data.items.every((row) => row.groupId === 2)).toBe(true);
    expect(result.data.filteredCounts.novo).toBe(2);
    expect(result.data.counts.novo).toBe(3);
    // os chips de setor continuam mostrando todos
    expect(result.data.sectors.map((sector) => sector.id).sort()).toEqual([1, 2]);
  });

  it("a ordem por prioridade vale dentro de cada etapa", async () => {
    const urgent = { ...ticket("Novo", 1), priority_id: 3, priority: "3 high" } as ZammadExpandedTicket;
    const old = ticket("Novo", 1, 1, "2026-11-01T12:00:00.000Z");
    setup([old, urgent], []);
    const result = await getQueueBoard(requester, { sort: "prioridade" });
    if (!result.success) throw new Error("falhou");
    expect(result.data.items[0].id).toBe(urgent.id);
  });
});

describe("fila do gestor — cache das leituras", () => {
  it("trocar de aba ou de filtro não volta ao Zammad", async () => {
    setup([ticket("Novo", 1, 1), ticket("Autorizado", 1, 2)], [ticket("Em andamento", 5)]);
    await getQueueBoard(requester);
    await getQueueBoard(requester, { bucket: "novo" });
    await getQueueBoard(requester, { groupId: 2, sort: "prioridade" });
    await getManagerDashboard(requester);
    await getQueueBoard(requester, { bucket: "finalizado" });
    expect(searchTicketsByOwner).toHaveBeenCalledTimes(2);
  });

  it("uma escrita do plugin no Zammad descarta o cache", async () => {
    setup([ticket("Novo", 1)], []);
    await getQueueBoard(requester);
    const listeners = (globalThis as { __colaboraWriteListeners?: (() => void)[] }).__colaboraWriteListeners ?? [];
    expect(listeners.length).toBeGreaterThan(0);
    for (const listener of listeners) listener();
    await getQueueBoard(requester);
    expect(searchTicketsByOwner).toHaveBeenCalledTimes(4);
  });

  it("a aba Finalizado usa a mesma leitura (a busca já traz os encerrados)", async () => {
    setup([ticket("Novo", 1)], [ticket("Finalizado", 5)]);
    await getQueueBoard(requester);
    const finished = await getQueueBoard(requester, { bucket: "finalizado" });
    if (!finished.success) throw new Error("falhou");
    expect(finished.data.items).toHaveLength(1);
    expect(searchTicketsByOwner).toHaveBeenCalledTimes(2);
  });

  it("uma busca de agente que falhou não vai para o cache", async () => {
    setup([ticket("Novo", 1)], []);
    searchTicketsByOwner.mockImplementation(async (_requester: unknown, ownerId: number) =>
      ownerId === 1 ? { success: true, data: [] } : { success: false, error: { code: "x", message: "timeout" } },
    );
    await getQueueBoard(requester);
    await getQueueBoard(requester);
    expect(searchTicketsByOwner).toHaveBeenCalledTimes(4);
  });
});

describe("fila do gestor — abas de etapa", () => {
  it("uma etapa traz as linhas dela, com tags", async () => {
    setup([ticket("Novo", 1), ticket("Autorizado", 1)], []);
    const result = await getQueueBoard(requester, { bucket: "novo" });
    if (!result.success) throw new Error("falhou");
    expect(result.data.items.map((row) => row.bucket)).toEqual(["novo"]);
    expect(loadTicketTags).toHaveBeenCalledTimes(1);
    // as contagens das outras abas continuam disponíveis
    expect(result.data.counts.autorizado).toBe(1);
  });

  it("Finalizado: busca os encerrados dos agentes, sem tags, e a aba passa a ter número", async () => {
    setup([ticket("Finalizado", 1)], [ticket("Finalizado", 5), ticket("Em andamento", 5)]);
    const result = await getQueueBoard(requester, { bucket: "finalizado" });
    if (!result.success) throw new Error("falhou");
    expect(result.data.items).toHaveLength(2);
    expect(result.data.uncounted).toEqual([]);
    expect(loadTicketTags).not.toHaveBeenCalled();
    // sem responsável + do agente (com os encerrados)
    expect(searchTicketsByOwner).toHaveBeenCalledTimes(2);
  });

  it("fora de Finalizado, a aba Finalizado fica sem número", async () => {
    setup([ticket("Novo", 1)], []);
    const result = await getQueueBoard(requester);
    if (!result.success) throw new Error("falhou");
    expect(result.data.uncounted).toEqual(["finalizado"]);
  });
});

describe("Início do gestor", () => {
  it("Não autorizado espera o solicitante: não entra no Precisa de você", async () => {
    setup([ticket("Novo", 1), ticket("Não autorizado", 1)], []);
    const result = await getManagerDashboard(requester);
    if (!result.success) throw new Error("falhou");
    expect(result.data.data.attention.items.map((row) => [row.bucket, row.reason])).toEqual([["novo", "decisao"]]);
  });

  it("conta entraram × finalizados e o tempo até finalizar pela leitura do Zammad quando o banco não tem registro", async () => {
    const now = Date.now();
    const iso = (offsetDays: number) => new Date(now - offsetDays * 86_400_000).toISOString();
    const done = { ...ticket("Finalizado", 5, 1, iso(5)), close_at: iso(2), updated_at: iso(2) } as ZammadExpandedTicket;
    setup([ticket("Novo", 1, 1, iso(1))], [done, ticket("Em andamento", 5, 1, iso(3))]);
    const result = await getManagerDashboard(requester, { days: 7 });
    if (!result.success) throw new Error("falhou");
    const { flow, leadTime, kpis, history } = result.data.data;
    expect(flow).toMatchObject({ entered: 3, finished: 1, openNow: 2 });
    expect(leadTime.finished).toBe(1);
    expect(leadTime.currentS).toBeGreaterThan(0);
    expect(kpis.queue).toBe(1);
    expect(history).toEqual({ available: true, pending: 0 });
  });

  it("o banco fora do ar não derruba a tela: só os blocos do histórico ficam indisponíveis", async () => {
    setup([ticket("Novo", 1)], []);
    listIntervalsByGroups.mockRejectedValueOnce(new Error("db down"));
    const result = await getManagerDashboard(requester);
    if (!result.success) throw new Error("falhou");
    expect(result.data.data.stages).toBeNull();
    expect(result.data.data.history.available).toBe(false);
    expect(result.data.data.kpis.queue).toBe(1);
  });

  it("chamado com a tag teste não entra em nenhuma conta do Início, mas continua na Fila", async () => {
    const real = ticket("Novo", 1);
    const test = ticket("Novo", 1);
    const testWork = ticket("Em andamento", 5);
    testIds = [test.id, testWork.id];
    setup([real, test], [testWork]);
    const result = await getManagerDashboard(requester);
    if (!result.success) throw new Error("falhou");
    const { kpis, attention, flow, loads } = result.data.data;
    expect(kpis.queue).toBe(1);
    expect(attention.items.map((row) => row.id)).toEqual([real.id]);
    expect(flow.openNow).toBe(1);
    expect(loads.busy).toEqual([]);
    const queue = await getQueueBoard(requester);
    if (!queue.success) throw new Error("falhou");
    expect(queue.data.counts.abertos).toBe(3);
  });

  it("chamado de teste sem tag (título TESTE, gatilho desligado) fica fora; 'tratar como real' devolve", async () => {
    const real = ticket("Novo", 1);
    const test = { ...ticket("Novo", 1), title: "TESTE Planner - integracao com o Colabora" } as ZammadExpandedTicket;
    setup([real, test], []);
    let result = await getManagerDashboard(requester);
    if (!result.success) throw new Error("falhou");
    expect(result.data.data.kpis.queue).toBe(1);
    expect(result.data.data.attention.items.map((row) => row.id)).toEqual([real.id]);

    testRules = { realNumbers: [String(test.number)] };
    clearManagerSnapshots();
    result = await getManagerDashboard(requester);
    if (!result.success) throw new Error("falhou");
    expect(result.data.data.kpis.queue).toBe(2);
  });

  it("registros do banco de chamados que a pessoa não enxerga (órfãos) não entram nas etapas nem nos finalizados", async () => {
    const now = Date.now();
    const at = (hoursAgo: number) => new Date(now - hoursAgo * 3_600_000);
    const real = ticket("Novo", 1, 1, at(10).toISOString());
    setup([real], []);
    listIntervalsByGroups.mockImplementation(async () => [
      interval(real.id, "Novo", at(10)),
      // Testes movidos para um setor sem vínculo: o banco ficou com o setor antigo e o intervalo aberto.
      interval(900, "Em análise", at(150)),
      interval(901, "Finalizado", at(20)),
      interval(902, "Em análise", at(200), at(30)),
      interval(902, "Finalizado", at(30)),
    ]);
    const result = await getManagerDashboard(requester, { days: 30, basis: "corrido" });
    if (!result.success) throw new Error("falhou");
    const { stages, flow } = result.data.data;
    expect(stages?.map((bar) => [bar.step, bar.tickets])).toEqual([["novo", 1]]);
    expect(flow).toMatchObject({ entered: 1, finished: 0 });
  });

  it("filtro de setor fora dos setores da pessoa é ignorado", async () => {
    setup([ticket("Novo", 1, 1)], []);
    const result = await getManagerDashboard(requester, { groupId: 99 });
    if (!result.success) throw new Error("falhou");
    expect(result.data.data.filters.selection).toEqual({});
  });
});

describe("fila do gestor — setor principal inteiro", () => {
  it("?area= pega o principal e os subsetores, e a árvore vem agrupada", async () => {
    const suporte = { ...ticket("Novo", 1, 3), group: "Tecnologia::Suporte" } as ZammadExpandedTicket;
    setup([ticket("Novo", 1, 1), suporte, ticket("Novo", 1, 2)], []);
    const result = await getQueueBoard(requester, { area: "Tecnologia" });
    if (!result.success) throw new Error("falhou");
    expect(result.data.filteredCounts.novo).toBe(2);
    expect(result.data.items.every((row) => row.groupId !== 2)).toBe(true);
    expect(result.data.sectorTree.map((node) => [node.label, node.children.map((child) => child.label)])).toEqual([
      ["Marketing", []],
      ["Tecnologia", ["Suporte"]],
    ]);
  });
});

describe("fila do gestor — filtro de prazo", () => {
  it("só os chamados em atendimento na faixa pedida", async () => {
    const late = { ...ticket("Em andamento", 5), prazo_entrega: "2020-01-01T12:00:00Z" } as unknown as ZammadExpandedTicket;
    setup([ticket("Novo", 1)], [late, ticket("Em andamento", 5)]);
    const result = await getQueueBoard(requester, { deadline: "vencido" });
    if (!result.success) throw new Error("falhou");
    expect(result.data.items.map((row) => row.id)).toEqual([late.id]);
  });
});
