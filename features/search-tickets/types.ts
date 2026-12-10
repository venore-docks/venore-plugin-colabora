import type { OperationResult } from "@venore/plugin-sdk";
import type { TicketStateColor, TicketStateTone } from "../../contracts/types";

export type TicketFilter = "all" | "open" | "closed";

export type SearchHit = {
  id: number;
  number: string;
  title: string;
  group: string;
  stateLabel: string;
  stateTone: TicketStateTone;
  stateColor: TicketStateColor;
  closed: boolean;
  /** Nome do solicitante, só para a equipe vendo chamado de outra pessoa; null no chamado da própria pessoa. */
  requesterName: string | null;
  updatedAt: string;
};

export type SearchTicketsData = {
  hits: SearchHit[];
  /** A busca por número olha também chamados antigos; a de texto olha os recentes. A tela avisa quando só olhou os recentes. */
  recentOnly: boolean;
};

export type SearchTicketsResult = OperationResult<SearchTicketsData>;
