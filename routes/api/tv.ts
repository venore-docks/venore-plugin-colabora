import { asPluginApiHandler, isPluginActive } from "@venore/plugin-sdk";
import { getTvBoardHandler, getTvTicketSummaryHandler } from "../../features/get-tv-board/handler";
import { clearedTvCookie, pairWithPin, tvCookie } from "../../shared/tv-auth";

// API da TV (v1.39.0). PÚBLICA no roteador: quem manda é o aparelho pareado (cookie do PIN), conferido em cada chamada.
//   POST /api/colabora/tv/pair     { pin }  → cookie do aparelho (5 erros travam por 1 min)
//   GET  /api/colabora/tv/board             → o quadro da tela a que o aparelho está pareado
//   GET  /api/colabora/tv/ticket?id=N       → resumo de um chamado desse quadro (o clique no cartão)
// Nada é guardado em cache do navegador ou de proxy: o quadro muda a toda hora e é de uso interno.
const NO_STORE = { "Cache-Control": "private, no-store" };
const DISABLED = "O plugin Colabora está desativado.";

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "desconhecido";
}

function statusOf(code: string): number {
  if (code === "colabora.tv_unpaired") return 401;
  if (code === "colabora.tv_locked") return 429;
  if (code === "colabora.tv_wrong_pin") return 401;
  if (code === "colabora.ticket_not_found") return 404;
  if (code === "colabora.tv_owner_inactive" || code === "colabora.tv_owner_not_manager") return 409;
  return 502;
}

export const postTvPair = asPluginApiHandler(async (request) => {
  if (!(await isPluginActive("colabora"))) return Response.json({ error: DISABLED }, { status: 404, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { pin?: unknown } | null;
  const pin = typeof body?.pin === "string" ? body.pin : "";
  const paired = await pairWithPin(pin, clientKey(request), request.headers.get("user-agent"));
  if (!paired.success) {
    const headers = new Headers(NO_STORE);
    return Response.json({ error: paired.error.message, code: paired.error.code }, { status: statusOf(paired.error.code), headers });
  }
  const headers = new Headers(NO_STORE);
  headers.append("Set-Cookie", tvCookie(paired.data.token));
  return Response.json({ ok: true, screen: paired.data.screenName }, { headers });
});

// Uma TV não precisa de mais de uma resposta a cada 10 s (a tela busca de 30 em 30 s): um recarregamento em laço, ou
// várias abas, repetem a resposta já pronta em vez de pedir de novo ao Zammad.
const MIN_GAP_MS = 10_000;
const recent = new Map<string, { at: number; body: unknown }>();

export const getTvBoardRoute = asPluginApiHandler(async (request) => {
  if (!(await isPluginActive("colabora"))) return Response.json({ error: DISABLED }, { status: 404, headers: NO_STORE });
  const cookieKey = request.headers.get("cookie") ?? "";
  const cached = recent.get(cookieKey);
  if (cached && Date.now() - cached.at < MIN_GAP_MS) return Response.json(cached.body, { headers: NO_STORE });

  const result = await getTvBoardHandler();
  if (!result.success) {
    const headers = new Headers(NO_STORE);
    // Sem pareamento válido (PIN renovado, tela apagada): limpa o cookie e a TV volta ao teclado.
    if (result.error.code === "colabora.tv_unpaired") headers.append("Set-Cookie", clearedTvCookie());
    return Response.json({ error: result.error.message, code: result.error.code }, { status: statusOf(result.error.code), headers });
  }
  const body = { data: result.data };
  recent.set(cookieKey, { at: Date.now(), body });
  if (recent.size > 200) for (const key of recent.keys()) { recent.delete(key); break; }
  return Response.json(body, { headers: NO_STORE });
});

export const getTvTicketRoute = asPluginApiHandler(async (request) => {
  if (!(await isPluginActive("colabora"))) return Response.json({ error: DISABLED }, { status: 404, headers: NO_STORE });
  const id = Number(new URL(request.url).searchParams.get("id"));
  const result = await getTvTicketSummaryHandler(id);
  if (!result.success) return Response.json({ error: result.error.message, code: result.error.code }, { status: statusOf(result.error.code), headers: NO_STORE });
  return Response.json({ data: result.data }, { headers: NO_STORE });
});
