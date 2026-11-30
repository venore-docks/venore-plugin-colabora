// "Agir como" (v1.16.0): regras PURAS (sem servidor), testadas em act-as.test.ts. Quem aplica: shared/act-as-server.ts.
//
// No modo "agir como", o admin (permissão `colabora.act-as`) faz no Colabora o que a pessoa escolhida faria, e cada
// escrita vai ao Zammad com `X-On-Behalf-Of: <id dela no Zammad>`: valem as permissões, funções e gatilhos DELA.
// Guardas, por padrão:
//   - só chamados com a tag `teste` (marcados por gatilho do Zammad); criar chamado novo fica bloqueado;
//   - não age como quem administra o portal/Colabora;
// `COLABORA_ACT_AS_ALLOW_REAL=1` libera os dois (chamados reais e alvos administradores). Desligado por padrão.

export const ACT_AS_TEST_TAG = "teste";

export function actAsAllowReal(env: Record<string, string | undefined> = process.env): boolean {
  return env.COLABORA_ACT_AS_ALLOW_REAL === "1";
}

// null = pode escrever neste chamado.
export function actAsTicketBlock(tags: readonly string[] | null, allowReal: boolean): string | null {
  if (allowReal) return null;
  if (tags === null) return "Não foi possível ler as tags do chamado para confirmar que é de teste. Nada foi enviado.";
  if (tags.some((tag) => tag.trim().toLowerCase() === ACT_AS_TEST_TAG)) return null;
  return `No “agir como”, só chamados com a tag “${ACT_AS_TEST_TAG}” podem ser alterados. Nada foi enviado.`;
}

export function actAsCreateBlock(allowReal: boolean): string | null {
  return allowReal ? null : `No “agir como” não dá para abrir chamado novo: ele ainda não tem a tag “${ACT_AS_TEST_TAG}”. Use um chamado de teste existente.`;
}

export function actAsTargetBlock(targetIsAdmin: boolean, allowReal: boolean): string | null {
  return targetIsAdmin && !allowReal ? "Não é permitido agir como outro administrador do portal." : null;
}

// Valor do `X-On-Behalf-Of` numa ESCRITA: no "agir como", o id da pessoa no Zammad (o Zammad aceita id, login ou
// e-mail); no uso normal, o e-mail, como sempre foi. Toda escrita dos serviços usa isto.
export function writeAs(requester: { email: string; zammadUser: { id: number }; viewAs: { mode: "read" | "act" } | null }): string {
  return requester.viewAs?.mode === "act" ? String(requester.zammadUser.id) : requester.email;
}

export function actAsNoteText(adminName: string, targetName: string): string {
  return `Ação executada por ${adminName} em nome de ${targetName} (modo Agir como).`;
}

// Resumo do payload para a auditoria: nunca o texto, os anexos ou o motivo — só o que muda e o tamanho do que foi escrito.
export function summarizeActAsInput(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    if (key === "attachments" && Array.isArray(value)) out.attachments = value.length;
    else if (typeof value === "string" && /message|reason|description|title/i.test(key)) out[`${key}Length`] = value.length;
    else if (typeof value === "number" || typeof value === "boolean" || value === null) out[key] = value;
    else if (typeof value === "string" && value.length <= 40) out[key] = value;
  }
  return out;
}
