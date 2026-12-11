import type { OperationResult } from "@venore/plugin-sdk";

export type ReportViewerView = { actorId: string; email: string; name: string | null; createdAt: string };

// A conta que lê os números por quem tem a flag: a dona do token de integração do Zammad.
export type IntegrationReaderView = {
  /** true = e-mail escolhido no admin; false = a conta dona do token de integração (padrão). */
  configured: boolean;
  name: string | null;
  email: string;
  /** Setores ativos que a conta enxerga no Zammad / total de setores ativos. 0 = o relatório fica vazio. */
  readableSectors: number;
  totalSectors: number;
};

export type ReportAccessData = { viewers: ReportViewerView[]; reader: IntegrationReaderView | null; readerError: string | null; readerEmail: string };

export type AddViewersOutcome = { added: string[]; alreadyHave: string[]; notFound: string[]; invalid: string[]; truncated: boolean };

export type ReportCandidate = { id: string; name: string | null; email: string; alreadyHas: boolean };
export type SearchCandidatesResult = OperationResult<ReportCandidate[]>;
export type AddViewerResult = OperationResult<{ email: string }>;
export type ReportAccessResult = OperationResult<ReportAccessData>;
export type AddViewersResult = OperationResult<AddViewersOutcome>;
export type RemoveViewerResult = OperationResult<undefined>;
export type SaveReaderResult = OperationResult<string>;
