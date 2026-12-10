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
};

export type TvScreensOverview = {
  screens: TvScreenView[];
  // Setores que a pessoa que está criando atende (o quadro é lido em nome dela).
  groupOptions: TvGroupOption[];
  // Sem isto não dá para criar tela (ex.: a conta não é gestor no Zammad); texto para a página.
  blocked: string | null;
};

export type TvScreenInput = { name: string; groupIds: number[] };
export type TvPinResult = { id: string; pin: string };

export type TvScreensResult = OperationResult<TvScreensOverview>;
export type TvPinOutcome = OperationResult<TvPinResult>;
export type TvDoneResult = OperationResult<undefined>;
