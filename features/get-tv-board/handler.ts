import "server-only";
import { getBrandConfig } from "@venore/plugin-sdk/brand";
import { failure } from "../../shared/results";
import { readTvSession } from "../../shared/tv-auth";
import { getTvBoard, getTvTicketSummary } from "./service";
import type { TvBoardResult, TvTicketSummaryResult } from "./types";

const UNPAIRED = "Esta TV não está conectada. Digite o PIN de novo.";

// A borda da TV: quem pede é o APARELHO pareado (cookie do PIN), não uma pessoa logada. Sem pareamento válido, nada sai.
export async function getTvBoardHandler(): Promise<TvBoardResult> {
  const session = await readTvSession();
  if (!session) return failure("tv_unpaired", UNPAIRED);
  const brand = await getBrandConfig().catch(() => null);
  return getTvBoard(session.screen, { name: brand?.siteName ?? "", logoUrl: brand?.logoUrl ?? null });
}

export async function getTvTicketSummaryHandler(ticketId: number): Promise<TvTicketSummaryResult> {
  const session = await readTvSession();
  if (!session) return failure("tv_unpaired", UNPAIRED);
  if (!Number.isInteger(ticketId) || ticketId <= 0) return failure("ticket_not_found", "Chamado não encontrado.");
  return getTvTicketSummary(session.screen, ticketId);
}
