import "server-only";
import type { OperationResult } from "@venore/plugin-sdk";
import { recordAuditEvent } from "@venore/plugin-sdk/observability";
import { actAsAllowReal, actAsCreateBlock, actAsNoteText, actAsTicketBlock, summarizeActAsInput } from "./act-as";
import { canManageTicketState } from "./own-ticket";
import type { Requester } from "./requester";
import { failure } from "./results";
import { zammadRequest } from "./zammad-client";

// "Agir como" no servidor (regras puras em act-as.ts). Toda escrita dos handlers passa por `runActAs`: fora do modo
// "agir como" só executa a ação; dentro dele, nesta ordem:
//   1. guarda de escopo — chamado com a tag `teste` (lida AGORA do Zammad, sem cache); criar chamado é bloqueado;
//   2. executa a ação (o `X-On-Behalf-Of` com o id da pessoa sai de `writeAs`, em requester.ts);
//   3. auditoria no core (security_audit_events): admin real, alvo, chamado, ação, resumo do payload, resultado;
//   4. nota interna curta no chamado ("Ação executada por X em nome de Y"), para o histórico do Zammad não enganar.
// 3 e 4 são melhor esforço: a ação já aconteceu no Zammad e não é desfeita se eles falharem (fica no log).

export type ActAsAction = {
  /** Ex.: "reply-ticket", "customer-respond". Vira `colabora.act-as.<kind>` na auditoria. */
  kind: string;
  /** Chamado afetado; null = cria chamado novo. */
  ticketId: number | null;
  /** Entrada da ação; vai RESUMIDA para a auditoria (summarizeActAsInput: sem texto, motivo ou anexos). */
  input: object;
};

function isActing(requester: Requester): requester is Requester & { viewAs: NonNullable<Requester["viewAs"]> } {
  return requester.viewAs?.mode === "act";
}

function targetName(requester: Requester): string {
  return requester.name ?? requester.email;
}

// Tags do chamado lidas em nome da pessoa (sem cache: a guarda não pode decidir por uma leitura velha).
async function readTagsFresh(requester: Requester, ticketId: number): Promise<string[] | null> {
  const result = await zammadRequest<{ tags?: unknown }>(`tags?object=Ticket&o_id=${ticketId}`, { onBehalfOf: requester.email, timeoutMs: 10000 });
  if (!result.success || !Array.isArray(result.data?.tags)) return null;
  return result.data.tags.filter((tag): tag is string => typeof tag === "string");
}

// Pode escrever NESTE chamado? (Fora do "agir como", sempre.) Usado também para chamados tocados de tabela, como os
// que o "iniciar atendimento" pausa automaticamente.
export async function actAsMayTouch(requester: Requester, ticketId: number): Promise<boolean> {
  if (!isActing(requester)) return true;
  return actAsTicketBlock(await readTagsFresh(requester, ticketId), actAsAllowReal()) === null;
}

export async function runActAs<T>(requester: Requester, action: ActAsAction, run: () => Promise<OperationResult<T>>): Promise<OperationResult<T>> {
  if (!isActing(requester)) return run();

  const allowReal = actAsAllowReal();
  const block = action.ticketId === null ? actAsCreateBlock(allowReal) : actAsTicketBlock(await readTagsFresh(requester, action.ticketId), allowReal);
  let result: OperationResult<T>;
  if (block) {
    result = failure("act_as_blocked", block);
  } else {
    result = await run();
    if (!result.success && /^colabora\.(forbidden|request_failed)$/.test(result.error.code)) {
      result = failure(result.error.code.replace(/^colabora\./, ""), `O Zammad recusou a ação de ${targetName(requester)}: ${result.error.message}`);
    }
  }

  const createdId = result.success && result.data && typeof result.data === "object" ? (result.data as { id?: unknown }).id : undefined;
  const ticketId = action.ticketId ?? (typeof createdId === "number" ? createdId : null);
  await audit(requester, action, ticketId, result, Boolean(block));
  if (result.success && ticketId !== null) await addAttributionNote(requester, ticketId);
  return result;
}

async function audit(requester: Requester & { viewAs: NonNullable<Requester["viewAs"]> }, action: ActAsAction, ticketId: number | null, result: OperationResult<unknown>, blocked: boolean): Promise<void> {
  try {
    await recordAuditEvent({
      action: `colabora.act-as.${action.kind}`,
      actor: { id: requester.viewAs.adminActorId, type: "user" },
      outcome: result.success ? "success" : "failure",
      summary: `${requester.viewAs.adminName} agiu como ${targetName(requester)} (${action.kind}${ticketId ? `, chamado ${ticketId}` : ""}): ${result.success ? "ok" : blocked ? "bloqueado" : "recusado"}`,
      detail: {
        adminActorId: requester.viewAs.adminActorId,
        targetActorId: requester.actorId,
        targetZammadUserId: requester.zammadUser.id,
        ticketId,
        kind: action.kind,
        input: summarizeActAsInput(action.input as Record<string, unknown>),
        blocked,
        error: result.success ? null : result.error.code,
      },
    });
  } catch {
    console.error(`[colabora] act-as: auditoria nao gravada (${action.kind}, chamado ${ticketId ?? "-"})`);
  }
}

// Nota interna. Primeiro como o admin real (a conta dele no Zammad); se ela não alcança o chamado, como a pessoa —
// mas só se ela for da equipe: o Zammad força artigo de CLIENTE a ser público, e a nota viraria mensagem ao solicitante.
async function addAttributionNote(requester: Requester & { viewAs: NonNullable<Requester["viewAs"]> }, ticketId: number): Promise<void> {
  const text = actAsNoteText(requester.viewAs.adminName, targetName(requester));
  const body = { ticket_id: ticketId, subject: "Agir como", body: `<p>${escapeHtml(text)}</p>`, content_type: "text/html", type: "note", sender: "Agent", internal: true };
  const candidates = [requester.viewAs.adminEmail];
  if (await canManageTicketState(requester)) candidates.push(String(requester.zammadUser.id));
  for (const who of candidates.filter(Boolean)) {
    const created = await zammadRequest<{ internal?: boolean }>("ticket_articles", { method: "POST", onBehalfOf: who, body, timeoutMs: 20000 });
    if (created.success) return;
  }
  console.warn(`[colabora] act-as: nota interna nao gravada no chamado ${ticketId}`);
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
