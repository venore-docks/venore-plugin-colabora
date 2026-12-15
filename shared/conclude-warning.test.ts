import { describe, expect, it } from "vitest";
import type { AgentControls } from "../contracts/types";
import { canConcludeFrom, openTasksWarning, withConcludeWarning } from "./conclude-warning";

const action = (target: string) => ({ stateId: 1, target, label: target, prompt: "", color: "success", reason: "none", done: "" });
const controls = (targets: string[], conclude: "ok" | "blocked" | null) =>
  ({ flowActions: targets.map(action), replyChoice: { fromLabel: "a", baseLabel: "a", wait: false, conclude, concludeBlocked: null } }) as unknown as AgentControls;

describe("aviso de tarefas abertas ao concluir", () => {
  it("texto no singular e no plural; nada sem tarefa aberta", () => {
    expect(openTasksWarning(0)).toBeNull();
    expect(openTasksWarning(1)).toContain("1 tarefa aberta");
    expect(openTasksWarning(3)).toContain("3 tarefas abertas");
  });

  it("entra só no Concluir (botão e opção da resposta)", () => {
    const result = withConcludeWarning(controls(["em_pausa", "concluido"], "ok"), "aviso");
    expect(result.flowActions.map((item) => item.warning ?? null)).toEqual([null, "aviso"]);
    expect(result.replyChoice?.concludeWarning).toBe("aviso");
  });

  it("sem aviso nada muda; sem concluir na resposta, a resposta fica como está", () => {
    const base = controls(["concluido"], null);
    expect(withConcludeWarning(base, null)).toBe(base);
    expect(withConcludeWarning(base, "aviso").replyChoice?.concludeWarning).toBeUndefined();
  });

  it("só conta as tarefas quando dá para concluir daqui", () => {
    expect(canConcludeFrom(controls(["em_pausa"], null))).toBe(false);
    expect(canConcludeFrom(controls(["concluido"], null))).toBe(true);
    expect(canConcludeFrom(controls([], "ok"))).toBe(true);
  });
});
