import type { ZammadAttribute } from "../contracts/zammad";
import { type FlowActor, type FlowStep, canMoveTo } from "./flow";
import { flattenOptions } from "./workflow";

// "Responder e aguardar" (v1.29.0). Puro: testado em reply-outcome.test.ts. Plano: docs/plano-responder-e-aguardar.md.
//
// Toda resposta PÚBLICA da equipe que tem consequência no fluxo passa por um diálogo que bloqueia: a pessoa escolhe o
// que a mensagem faz com o chamado. Ninguém precisa lembrar de mudar o estado.
//   Novo (gestor)            responder = iniciar a análise: o chamado passa para Em análise
//   Atribuído (responsável)  responder = iniciar o atendimento: o chamado passa para Em andamento
//   Em análise / Em andamento  a etapa continua, ou vai para Aguardando solicitante
//   Em andamento (responsável) também pode Concluir (filho aberto bloqueia, como no botão)
// A volta de Aguardando solicitante é do Zammad: o plugin grava a etapa de origem em `retorno_espera` e a data em
// `aguardando_desde` no MESMO envio; os gatilhos devolvem o chamado à origem quando o solicitante responde, o
// agendador lembra todo dia e finaliza em 7 dias sem resposta (tag `sem-respostas-do-solicitante`).

export type ReplyOutcome = "reply" | "wait" | "conclude";

// Campos do chamado no Zammad (docs/zammad-fem.md §1.5). Sem eles, a espera só vale a partir de Em andamento (o
// gatilho 30, de reserva, devolve para lá).
export const WAIT_RETURN_FIELD = "retorno_espera";
export const WAIT_SINCE_FIELD = "aguardando_desde";

// Etapas em que a resposta pergunta o que fazer (depois de Novo → Em análise ou Atribuído → Em andamento).
export const REPLY_BASE_STEPS: readonly FlowStep[] = ["em_analise", "em_andamento"];

export type ReplyPlan = {
  // Etapa atual do chamado.
  from: FlowStep;
  // Etapa em que o chamado fica ao responder (e para onde volta depois da espera).
  base: FlowStep;
  // Aguardar a resposta do solicitante é uma saída possível.
  wait: boolean;
  // Concluir: "ok", "blocked" (filho aberto) ou null (não se aplica a quem responde ou à etapa).
  conclude: "ok" | "blocked" | null;
};

export type ReplyEnv = {
  // O Zammad tem o estado desta etapa (por nome).
  hasStep: (step: FlowStep) => boolean;
  // O campo `retorno_espera` aceita esta etapa como volta.
  canReturnTo: (step: FlowStep) => boolean;
  // Chamados filhos em aberto (só importa para Concluir).
  openChildren: number;
};

// null = a resposta não muda nada no fluxo: envia direto, sem diálogo.
export function replyPlan(step: FlowStep | null, actor: FlowActor, env: ReplyEnv): ReplyPlan | null {
  if (!step) return null;
  let base: FlowStep = step;
  if (step === "novo" && env.hasStep("em_analise") && canMoveTo("novo", "em_analise", actor)) base = "em_analise";
  if (step === "atribuido" && env.hasStep("em_andamento") && canMoveTo("atribuido", "em_andamento", actor)) base = "em_andamento";
  if (!REPLY_BASE_STEPS.includes(base)) return null;

  // Sem o campo de volta, só Em andamento pode esperar (o gatilho de reserva devolve para lá).
  const wait = env.hasStep("aguardando_solicitante") && canWaitFrom(base, actor) && (base === "em_andamento" || env.canReturnTo(base));
  // Concluir só a partir de Em andamento (de Atribuído pularia o atendimento), e só quem o fluxo deixa.
  const conclude = step === "em_andamento" && env.hasStep("concluido") && canMoveTo("em_andamento", "concluido", actor) ? (env.openChildren > 0 ? "blocked" : "ok") : null;

  const plan: ReplyPlan = { from: step, base, wait, conclude };
  return base === step && !wait && !conclude ? null : plan;
}

// Quem chega à etapa base pode levá-la a Aguardando solicitante (o gestor em Em análise; gestor ou responsável em Em
// andamento). Avaliado na etapa BASE: em Novo, o gestor primeiro passa a Em análise, no mesmo clique.
function canWaitFrom(base: FlowStep, actor: FlowActor): boolean {
  return canMoveTo(base, "aguardando_solicitante", actor);
}

export function outcomeAllowed(plan: ReplyPlan | null, outcome: ReplyOutcome): boolean {
  if (outcome === "reply") return true;
  if (!plan) return false;
  return outcome === "wait" ? plan.wait : plan.conclude === "ok";
}

// Valores aceitos pelo campo `retorno_espera` (opções do Zammad).
export function returnOptions(attributes: readonly ZammadAttribute[]): string[] {
  const attribute = attributes.find((candidate) => candidate.name === WAIT_RETURN_FIELD && candidate.active !== false);
  return attribute ? flattenOptions(attribute.data_option?.options).map((option) => option.value).filter(Boolean) : [];
}

export function hasWaitSinceField(attributes: readonly ZammadAttribute[]): boolean {
  return attributes.some((candidate) => candidate.name === WAIT_SINCE_FIELD && candidate.active !== false);
}

// Para onde Aguardando solicitante volta: a etapa gravada no chamado; sem ela, Em andamento (comportamento antigo).
export function waitOrigin(ticket: Record<string, unknown>): FlowStep {
  const value = ticket[WAIT_RETURN_FIELD];
  return value === "em_analise" ? "em_analise" : "em_andamento";
}

// Campos que acompanham a entrada em Aguardando solicitante (só os que o Zammad tem).
export function waitFields(base: FlowStep, attributes: readonly ZammadAttribute[], now: Date): Record<string, string> {
  const fields: Record<string, string> = {};
  if (returnOptions(attributes).includes(base)) fields[WAIT_RETURN_FIELD] = base;
  if (hasWaitSinceField(attributes)) fields[WAIT_SINCE_FIELD] = now.toISOString();
  return fields;
}
