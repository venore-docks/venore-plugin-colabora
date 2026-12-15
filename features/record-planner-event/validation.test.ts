import { describe, expect, it } from "vitest";
import { mergeHistory, plannerHistoryEntries, describeHistoryEntry } from "../../shared/ticket-history";
import { PLANNER_EVENT_MAX, cleanPlannerEvent } from "./validation";

describe("cleanPlannerEvent", () => {
  it("limpa o texto e exige chamado válido", () => {
    expect(cleanPlannerEvent({ ticketId: 7, text: "  Tarefa   concluída:\n Trocar lâmpadas " })).toEqual({ ticketId: 7, text: "Tarefa concluída: Trocar lâmpadas" });
    expect(cleanPlannerEvent({ ticketId: 0, text: "x" })).toBeNull();
    expect(cleanPlannerEvent({ ticketId: "7", text: "x" })).toBeNull();
    expect(cleanPlannerEvent({ ticketId: 7, text: "   " })).toBeNull();
    expect(cleanPlannerEvent(null)).toBeNull();
  });

  it("corta textos longos", () => {
    expect(cleanPlannerEvent({ ticketId: 7, text: "a".repeat(PLANNER_EVENT_MAX + 50) })?.text).toHaveLength(PLANNER_EVENT_MAX);
  });
});

describe("eventos do planner no histórico", () => {
  it("entram na linha do tempo, na ordem, com quem fez", () => {
    const zammad = [
      { at: "2026-12-01T10:00:00.000Z", kind: "created" as const, from: null, to: null, byName: "Ana" },
      { at: "2026-12-03T10:00:00.000Z", kind: "state" as const, from: "Novo", to: "Em análise", byName: "Bia" },
    ];
    const planner = plannerHistoryEntries([{ note: "Planner criado", createdAt: new Date("2026-12-02T10:00:00.000Z"), actorName: "Caio" }]);
    const merged = mergeHistory(zammad, planner);
    expect(merged.map((entry) => entry.kind)).toEqual(["created", "planner", "state"]);
    expect(describeHistoryEntry(merged[1])).toBe("Planner: Planner criado");
    expect(merged[1].byName).toBe("Caio");
  });
});
