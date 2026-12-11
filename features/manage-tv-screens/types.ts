import type { OperationResult } from "@venore/plugin-sdk";

export type TvGroupOption = { id: number; name: string };

export type TvScreenView = {
  id: string;
  name: string;
  groupIds: number[];
  ownerEmail: string;
  devices: number;
  lastSeenAt: string | null;
  createdAt: string;
  pinChangedAt: string;
  // Setores da tela sem gestor ativo no Zammad (a TV não mostra os chamados deles).
  uncovered: number[];
};

export type TvScreensOverview = {
  screens: TvScreenView[];
  // Todos os setores ativos do Zammad.
  groupOptions: TvGroupOption[];
  // Sem isto não dá para criar tela; texto para a página.
  blocked: string | null;
};

export type TvScreenInput = { name: string; groupIds: number[] };
export type TvPinResult = { id: string; pin: string };

export type TvScreensResult = OperationResult<TvScreensOverview>;
export type TvPinOutcome = OperationResult<TvPinResult>;
export type TvDoneResult = OperationResult<undefined>;
