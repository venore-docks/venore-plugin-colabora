import "server-only";
import { cache } from "react";
import { getAppViewer, getTicket } from "../../index";

// A página do chamado e a barra contextual dela são renderizadas na MESMA requisição: com `cache` o chamado
// (e quem vê) é lido do Zammad uma vez só, e as duas regiões mostram o mesmo estado. A URL traz o NÚMERO do chamado.
export const loadTicketForView = cache((ticketNumber: string) => getTicket({ ticketNumber, asAgent: true }));
// Pelo id interno: só para o redirecionamento de links antigos (/chamado/id/:id) para a URL com o número.
export const loadTicketByIdForView = cache((ticketId: number) => getTicket({ ticketId, asAgent: true }));
export const loadViewerForView = cache(() => getAppViewer());
