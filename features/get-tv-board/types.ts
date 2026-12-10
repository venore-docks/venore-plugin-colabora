import type { OperationResult } from "@venore/plugin-sdk";
import type { TicketStateColor, TimeBudget } from "../../contracts/types";
import type { SerializedCalendar } from "../../shared/business-hours";
import type { StageBucket } from "../../shared/queue-buckets";
import type { TvCard } from "../../shared/tv-board";

// O quadro de uma tela de TV: os chamados abertos dos setores dela, no formato do cartão (shared/tv-board.ts), e o
// calendário de atendimento para o navegador refazer prazo e "em risco" sem pedir de novo.
export type TvBoardData = {
  screen: { id: string; name: string };
  // Marca da instituição (Configurações → Marca do portal); null = sem logo.
  brand: { name: string; logoUrl: string | null };
  cards: TvCard[];
  calendar: SerializedCalendar;
  measuredAt: string;
};

// Resumo de UM chamado (o que abre ao clicar no cartão). Só o que é público: nunca nota interna.
export type TvTicketSummary = {
  id: number;
  number: string;
  title: string;
  stage: StageBucket;
  stateLabel: string;
  color: TicketStateColor;
  groupName: string;
  requesterName: string | null;
  ownerName: string | null;
  createdAt: string;
  deadline: string | null;
  budget: TimeBudget | null;
  calendar: SerializedCalendar;
  // Texto do pedido (primeira mensagem pública), cortado.
  request: string;
  // As últimas mensagens públicas, da mais nova para a mais antiga.
  activities: { at: string; author: string; text: string }[];
};

export type TvBoardResult = OperationResult<TvBoardData>;
export type TvTicketSummaryResult = OperationResult<TvTicketSummary>;
