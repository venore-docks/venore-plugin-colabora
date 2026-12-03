import { describe, expect, it } from "vitest";
import type { ZammadAttribute } from "../contracts/zammad";
import type { FlowStep } from "./flow";
import { WAIT_RETURN_FIELD, WAIT_SINCE_FIELD, outcomeAllowed, replyPlan, returnOptions, waitFields, waitOrigin } from "./reply-outcome";

// Diálogo da resposta (v1.29.0): o que a resposta pública da equipe pode fazer com o chamado.
const gestor = { supervisor: true, worker: false };
const agente = { supervisor: false, worker: true };
const ambos = { supervisor: true, worker: true };
const ALL: FlowStep[] = ["novo", "em_analise", "autorizado", "atribuido", "nao_autorizado", "reavaliacao", "em_andamento", "em_pausa", "aguardando_solicitante", "concluido", "finalizado"];
const env = (overrides: Partial<{ steps: FlowStep[]; returns: FlowStep[]; openChildren: number }> = {}) => {
  const steps = overrides.steps ?? ALL;
  const returns = overrides.returns ?? ["em_analise", "em_andamento"];
  return { hasStep: (step: FlowStep) => steps.includes(step), canReturnTo: (step: FlowStep) => returns.includes(step), openChildren: overrides.openChildren ?? 0 };
};

describe("replyPlan: quando a resposta pergunta o que fazer", () => {
  it("gestor em Em análise: aguardar ou só responder (não conclui)", () => {
    expect(replyPlan("em_analise", gestor, env())).toEqual({ from: "em_analise", base: "em_analise", wait: true, conclude: null });
  });

  it("gestor em Novo: responder inicia a análise, e pode aguardar a partir dela", () => {
    expect(replyPlan("novo", gestor, env())).toEqual({ from: "novo", base: "em_analise", wait: true, conclude: null });
  });

  it("responsável em Em andamento: aguardar, só responder ou concluir", () => {
    expect(replyPlan("em_andamento", agente, env())).toEqual({ from: "em_andamento", base: "em_andamento", wait: true, conclude: "ok" });
  });

  it("responsável em Atribuído: responder inicia o atendimento; concluir direto não (pularia o atendimento)", () => {
    expect(replyPlan("atribuido", agente, env())).toEqual({ from: "atribuido", base: "em_andamento", wait: true, conclude: null });
  });

  it("gestor em Em andamento aguarda, mas não conclui (só o responsável conclui)", () => {
    expect(replyPlan("em_andamento", gestor, env())).toMatchObject({ wait: true, conclude: null });
    expect(replyPlan("em_andamento", ambos, env())).toMatchObject({ wait: true, conclude: "ok" });
  });

  it("filho aberto bloqueia concluir (a saída aparece desabilitada)", () => {
    expect(replyPlan("em_andamento", agente, env({ openChildren: 2 }))?.conclude).toBe("blocked");
  });

  it("gestor em Atribuído não inicia o atendimento por ninguém: envia direto", () => {
    expect(replyPlan("atribuido", gestor, env())).toBeNull();
  });

  it("etapas sem consequência enviam direto", () => {
    for (const step of ["autorizado", "reavaliacao", "nao_autorizado", "em_pausa", "aguardando_solicitante", "concluido", "finalizado"] as FlowStep[]) {
      expect(replyPlan(step, ambos, env())).toBeNull();
    }
    expect(replyPlan(null, ambos, env())).toBeNull();
  });

  it("sem o campo de volta, Em análise não aguarda (o gatilho de reserva levaria a Em andamento)", () => {
    expect(replyPlan("em_analise", gestor, env({ returns: [] }))).toBeNull();
    expect(replyPlan("novo", gestor, env({ returns: [] }))).toEqual({ from: "novo", base: "em_analise", wait: false, conclude: null });
    // Em andamento continua aguardando: é o comportamento antigo (gatilho 30).
    expect(replyPlan("em_andamento", agente, env({ returns: [] }))?.wait).toBe(true);
  });

  it("sem o estado Aguardando solicitante no Zammad, só concluir pergunta", () => {
    const steps = ALL.filter((step) => step !== "aguardando_solicitante");
    expect(replyPlan("em_analise", gestor, env({ steps }))).toBeNull();
    expect(replyPlan("em_andamento", agente, env({ steps }))).toMatchObject({ wait: false, conclude: "ok" });
  });

  it("outcomeAllowed: o servidor recusa o que a tela não ofereceria", () => {
    const plan = replyPlan("em_analise", gestor, env());
    expect(outcomeAllowed(plan, "reply")).toBe(true);
    expect(outcomeAllowed(plan, "wait")).toBe(true);
    expect(outcomeAllowed(plan, "conclude")).toBe(false);
    expect(outcomeAllowed(null, "wait")).toBe(false);
    expect(outcomeAllowed(null, "reply")).toBe(true);
    expect(outcomeAllowed(replyPlan("em_andamento", agente, env({ openChildren: 1 })), "conclude")).toBe(false);
  });
});

describe("campos da espera no Zammad", () => {
  const attribute = (name: string, options?: Record<string, string>): ZammadAttribute => ({
    name,
    object: "Ticket",
    display: name,
    data_type: options ? "select" : "datetime",
    active: true,
    editable: true,
    position: 1,
    data_option: options ? { options } : {},
    screens: {},
  });
  const attributes = [attribute(WAIT_RETURN_FIELD, { em_analise: "Em análise", em_andamento: "Em andamento" }), attribute(WAIT_SINCE_FIELD)];
  const now = new Date("2026-12-03T12:00:00Z");

  it("grava a etapa de volta e o início da espera no mesmo envio", () => {
    expect(returnOptions(attributes)).toEqual(["em_analise", "em_andamento"]);
    expect(waitFields("em_analise", attributes, now)).toEqual({ [WAIT_RETURN_FIELD]: "em_analise", [WAIT_SINCE_FIELD]: "2026-12-03T12:00:00.000Z" });
  });

  it("só grava o que o Zammad tem", () => {
    expect(waitFields("em_andamento", [], now)).toEqual({});
    expect(waitFields("novo", attributes, now)).toEqual({ [WAIT_SINCE_FIELD]: "2026-12-03T12:00:00.000Z" });
  });

  it("a volta lida do chamado: Em análise, senão Em andamento (chamados de antes)", () => {
    expect(waitOrigin({ [WAIT_RETURN_FIELD]: "em_analise" })).toBe("em_analise");
    expect(waitOrigin({ [WAIT_RETURN_FIELD]: "em_andamento" })).toBe("em_andamento");
    expect(waitOrigin({})).toBe("em_andamento");
  });
});
