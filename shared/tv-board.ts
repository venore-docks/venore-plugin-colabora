import type { TicketStateColor, TimeBudget } from "../contracts/types";
import type { BusinessCalendar } from "./business-hours";
import { elapsedSince } from "./format";
import type { StageBucket } from "./queue-buckets";
import { formatDuration } from "./stage-timers";
import { liveBudget } from "./time-budget";

// Quadro de TV do setor (v1.39.0). Puro: servidor e navegador usam as mesmas regras; testado em tv-board.test.ts.
//
// Três buckets, cada um reúne vários estados do fluxo (de quem é a vez, como na Fila). Finalizado fica de fora.
//   decisao      o gestor decide     Novo, Em análise, Autorizado, Reavaliação
//   atendimento  com o agente        Atribuído, Em andamento, Em pausa (e estados que o Colabora não reconhece)
//   retorno      espera o retorno    Aguardando solicitante, Não autorizado, Concluído

export type TvBucketKey = "decisao" | "atendimento" | "retorno";

export const TV_BUCKETS: { key: TvBucketKey; label: string; hint: string; stages: StageBucket[] }[] = [
  { key: "decisao", label: "Esperando decisão", hint: "Novo · Em análise · Autorizado · Reavaliação", stages: ["novo", "analise", "autorizado", "reavaliacao"] },
  { key: "atendimento", label: "Em atendimento", hint: "Atribuído · Em andamento · Em pausa", stages: ["atribuido", "andamento", "pausa", "outros"] },
  { key: "retorno", label: "Aguardando retorno", hint: "Aguardando solicitante · Não autorizado · Concluído", stages: ["aguardando", "nao_autorizado", "concluido"] },
];

export function tvBucketOf(stage: StageBucket): TvBucketKey | null {
  return TV_BUCKETS.find((bucket) => bucket.stages.includes(stage))?.key ?? null;
}

// Um chamado no quadro. Só o que a leitura da equipe já traz (sem leitura por chamado): nada de solicitante nem tags.
export type TvCard = {
  id: number;
  number: string;
  title: string;
  stage: StageBucket;
  stateLabel: string;
  color: TicketStateColor;
  ownerName: string | null;
  createdAt: string;
  // Desde quando está neste estado (início da etapa registrado, ou a última atualização do Zammad).
  since: string;
  budget: TimeBudget | null;
};

// "Aguardando solicitante" é longo para o selo do cartão.
export function badgeLabel(stateLabel: string): string {
  return stateLabel === "Aguardando solicitante" ? "Aguardando" : stateLabel;
}

export type TvAlertKind = "late" | "risk" | "fresh";
export type TvAlert = { kind: TvAlertKind | null; text: string };

// Chegou há menos disso em Novo: o cartão pisca (a TV é onde a equipe percebe que chegou pedido).
export const FRESH_MS = 10 * 60 * 1000;

// O sinal do cartão e o texto do canto: vencido (vermelho, com há quanto tempo), em risco (âmbar), chegou agora (azul) ou
// só o tempo no estado. Prazo vencido ganha de tudo; o resto vem de `liveBudget` (shared/time-budget.ts).
export function cardAlert(card: TvCard, calendar: BusinessCalendar, now: Date): TvAlert {
  if (card.budget) {
    const status = liveBudget(card.budget, calendar, now);
    if (status.deadline?.tone === "overdue") return { kind: "late", text: `venceu há ${formatDuration(status.deadline.overdueMs / 1000)}` };
    if (status.level === "over") return { kind: "risk", text: "acima do previsto" };
    if (status.level === "risk") return { kind: "risk", text: "em risco" };
  }
  const age = now.getTime() - Date.parse(card.createdAt);
  if (card.stage === "novo" && age >= 0 && age < FRESH_MS) return { kind: "fresh", text: elapsedSince(card.createdAt, now) };
  return { kind: null, text: elapsedSince(card.since, now) };
}

const SEVERITY: Record<TvAlertKind | "none", number> = { late: 0, risk: 1, fresh: 2, none: 3 };

// Dentro de cada bucket: vencidos, em risco e recém-chegados no topo; depois o mais antigo primeiro.
export function sortTvCards(cards: readonly TvCard[], calendar: BusinessCalendar, now: Date): TvCard[] {
  const keyed = cards.map((card) => ({ card, rank: SEVERITY[cardAlert(card, calendar, now).kind ?? "none"], created: Date.parse(card.createdAt) || 0 }));
  keyed.sort((a, b) => a.rank - b.rank || a.created - b.created || a.card.id - b.card.id);
  return keyed.map((entry) => entry.card);
}

export function bucketCards(cards: readonly TvCard[]): Record<TvBucketKey, TvCard[]> {
  const out: Record<TvBucketKey, TvCard[]> = { decisao: [], atendimento: [], retorno: [] };
  for (const card of cards) {
    const key = tvBucketOf(card.stage);
    if (key) out[key].push(card);
  }
  return out;
}

export type TvAlertCounts = { late: number; risk: number };

export function alertCounts(cards: readonly TvCard[], calendar: BusinessCalendar, now: Date): TvAlertCounts {
  const counts: TvAlertCounts = { late: 0, risk: 0 };
  for (const card of cards) {
    const kind = cardAlert(card, calendar, now).kind;
    if (kind === "late") counts.late += 1;
    else if (kind === "risk") counts.risk += 1;
  }
  return counts;
}

// ---- Regra de resize ---------------------------------------------------------------------------------------------------
// Cada bucket escolhe a maior escala (de SCALE_MAX a SCALE_MIN) em que TODOS os cartões cabem sem rolar. A medida (o que
// cabe) é do navegador; esta parte decide quando MUDAR a escala mostrada, para a tela não "respirar" a cada atualização:
// encolhe na hora (senão um cartão ficaria cortado) e só volta a crescer depois de `holdMs` estável.
export const SCALE_MAX = 1;
export const SCALE_MIN = 0.3;
export const SCALE_STEP = 0.02;
export const GROW_HOLD_MS = 3 * 60 * 1000;

export type ScaleState = { scale: number; since: number };

export function settleScale(state: ScaleState | null, wanted: number, now: number, holdMs = GROW_HOLD_MS): ScaleState {
  if (state === null) return { scale: wanted, since: now };
  if (wanted < state.scale) return { scale: wanted, since: now };
  if (wanted > state.scale && now - state.since >= holdMs) return { scale: wanted, since: now };
  return state;
}
