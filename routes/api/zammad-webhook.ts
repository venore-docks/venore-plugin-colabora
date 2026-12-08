import { after } from "next/server";
import { asPluginApiHandler, isPluginActive } from "@venore/plugin-sdk";
import { clearManagerSnapshots } from "../../shared/manager-snapshot";
import { notifyFromWebhook } from "../../shared/push-notify";
import { isValidZammadSignature, webhookTicketId } from "../../shared/webhook-signature";

// POST /api/colabora/webhook/zammad — webhook do Zammad (v1.20.0), disparado por um gatilho a cada mudança de chamado.
// Serve aos avisos push e descarta a leitura da equipe em cache (o que muda direto no Zammad, inclusive pelos gatilhos). PÚBLICO, mas só aceita corpo
// assinado: no Zammad, o webhook usa o "Token de assinatura HMAC SHA1" = COLABORA_WEBHOOK_SECRET (variável de
// ambiente; nunca setting). Responde logo e trabalha depois da resposta (`after`).
const MAX_BODY = 512 * 1024;

export const postZammadWebhook = asPluginApiHandler(async (request) => {
  const secret = process.env.COLABORA_WEBHOOK_SECRET?.trim() ?? "";
  if (!secret) return Response.json({ error: "Webhook desligado (falta COLABORA_WEBHOOK_SECRET)." }, { status: 503 });
  if (!(await isPluginActive("colabora"))) return Response.json({ error: "O plugin de chamados está desativado." }, { status: 404 });

  const body = await request.text();
  if (body.length > MAX_BODY) return Response.json({ error: "Corpo grande demais." }, { status: 413 });
  if (!isValidZammadSignature(body, request.headers.get("x-hub-signature"), secret)) {
    return Response.json({ error: "Assinatura inválida." }, { status: 401 });
  }

  let payload: unknown = null;
  try {
    payload = JSON.parse(body);
  } catch {
    return Response.json({ error: "Corpo não é JSON." }, { status: 400 });
  }
  const ticketId = webhookTicketId(payload);
  if (!ticketId) return Response.json({ ok: true, ignored: "sem chamado" });

  // O chamado mudou no Zammad: Fila, Início, Equipe e carga leem de novo na próxima tela (v1.33.5).
  clearManagerSnapshots();
  after(() => notifyFromWebhook(ticketId, payload));
  return Response.json({ ok: true });
});
