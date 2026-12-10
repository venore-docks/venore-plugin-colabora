import "server-only";
import { getTicketIdByNumber, saveTicketNumber } from "./ticket-store";

// Registro número → id dos chamados criados pelo portal (ver `colTicketNumbers`). Banco fora do ar não pode derrubar a
// abertura nem a tela do chamado: a falha só devolve o comportamento antigo (esperar a busca do Zammad).
export async function rememberTicketNumber(ticket: { id: number; number: string }): Promise<void> {
  try {
    await saveTicketNumber(String(ticket.number), ticket.id);
  } catch {
    console.warn(`[colabora] nao registrou o numero do chamado ${ticket.id}`);
  }
}

export async function recallTicketId(number: string): Promise<number | null> {
  try {
    return await getTicketIdByNumber(number);
  } catch {
    console.warn("[colabora] registro de numeros de chamado indisponivel");
    return null;
  }
}
