import type { WizardField, WizardStep } from "../contracts/types";
import type { Answers } from "./answers";

// Dicas de autoatendimento na abertura (v1.23.0). Puro: testado em self-service.test.ts.
//
// Tudo é configurado no Zammad, por setor, sem código:
//   - dica = campo BOOLEANO cujo nome começa com `dica_`; o texto da pergunta é a exibição do campo ("… Resolveu?");
//   - quando e em que ordem cada dica aparece = Core Workflows (ex.: dica 2 quando a dica 1 = Não), como qualquer campo
//     condicional — o wizard já reavalia e encaixa a dica na etapa do campo que a libera;
//   - `resolvido_na_abertura` (booleano) = o plugin marca quando a pessoa responde Sim a uma dica; um gatilho do Zammad
//     leva o chamado a Finalizado com a tag `resolvido-na-abertura`.
// Sim em qualquer dica: o wizard pula Pedido e Revisão e cria o chamado já resolvido (o chamado existe para a métrica:
// `dica_x:true` = resolveu, `dica_x:false` = viu e não resolveu). Por isso as dicas não podem ter valor padrão no Zammad.

export const TIP_PREFIX = "dica_";
export const SELF_RESOLVED_FIELD = "resolvido_na_abertura";
export const SELF_RESOLVED_TAG = "resolvido-na-abertura";

export function isTipField(field: Pick<WizardField, "name" | "type">): boolean {
  return field.type === "boolean" && field.name.startsWith(TIP_PREFIX);
}

// A primeira dica (na ordem dos campos) respondida com Sim; null = nenhuma.
export function resolvedTip(fields: readonly WizardField[], answers: Answers): WizardField | null {
  return fields.find((field) => isTipField(field) && answers[field.name] === true) ?? null;
}

// Os campos que valem para o chamado resolvido na abertura: os das etapas até a da dica (inclusive), e dentro dessa
// etapa só até a dica. O que viria depois não foi perguntado e não é cobrado. Se uma etapa posterior tiver campo
// OBRIGATÓRIO no Zammad, a criação pela API falha: as dicas devem vir depois dos obrigatórios (ou um Core Workflow
// torna os demais opcionais quando a dica é Sim — aí eles nem aparecem como obrigatórios aqui).
export function fieldsUntilTip(steps: readonly WizardStep[], tipName: string): WizardField[] {
  const out: WizardField[] = [];
  for (const step of steps) {
    for (const field of step.fields) {
      out.push(field);
      if (field.name === tipName) return out;
    }
  }
  return out;
}

// Título do chamado resolvido na abertura (a pessoa não escreveu um). Ex.: "Resolvido na abertura: Suporte".
export function selfResolvedTitle(sectorLabel: string): string {
  return `Resolvido na abertura: ${sectorLabel}`.slice(0, 200);
}

// Descrição do chamado resolvido na abertura. O resumo das respostas (com cada dica e o Sim/Não) vem depois, no corpo.
export function selfResolvedDescription(tip: WizardField): string {
  return `Resolvido pelo próprio colaborador na abertura do chamado, com a orientação: “${tip.label.trim()}”`;
}

// Chamado resolvido na abertura (lido do Zammad). Fica fora das contas do gestor: entrou e saiu no mesmo instante.
export function isSelfResolvedTicket(ticket: { [SELF_RESOLVED_FIELD]?: unknown }): boolean {
  return ticket[SELF_RESOLVED_FIELD] === true;
}
