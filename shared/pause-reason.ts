// Motivo da pausa (campo `motivo_pausa` do Zammad) e o texto livre do "Outro" (v1.49.0). Puro: pause-reason.test.ts.
//
// O Zammad guarda só a OPÇÃO escolhida. Quando ela é "Outro", o diálogo pede a razão em texto: ela vai como nota
// INTERNA no mesmo envio (a equipe lê no chamado) e como anotação do plugin (`plugin_notes`, kind `pause_reason`), que o
// relatório e a tela do chamado leem sem abrir as mensagens de cada chamado.

// Opção do Zammad que pede a razão escrita.
export const OTHER_PAUSE_REASON = "outro";
export const PAUSE_DETAIL_MIN = 3;
export const PAUSE_DETAIL_MAX = 200;
export const PAUSE_DETAIL_NOTE_KIND = "pause_reason";

export function needsPauseDetail(reason: string | null | undefined): boolean {
  return (reason ?? "").trim() === OTHER_PAUSE_REASON;
}

// Mensagem de erro, ou null quando o texto vale. Só vale para "Outro"; nas outras opções o texto é ignorado.
export function pauseDetailError(reason: string | null | undefined, detail: string | null | undefined): string | null {
  if (!needsPauseDetail(reason)) return null;
  const text = (detail ?? "").trim();
  if (text.length < PAUSE_DETAIL_MIN) return "Escreva o motivo da pausa.";
  if (text.length > PAUSE_DETAIL_MAX) return `O motivo pode ter até ${PAUSE_DETAIL_MAX} caracteres.`;
  return null;
}

// Rótulo do motivo para a tela: a opção do Zammad e, no "Outro" com texto, "Outro: <texto>". Sem motivo, null.
export function pauseReasonText(reason: string | null | undefined, labels: ReadonlyMap<string, string>, detail?: string | null): string | null {
  const value = (reason ?? "").trim();
  if (!value) return null;
  const label = labels.get(value) ?? value;
  const extra = (detail ?? "").trim();
  return value === OTHER_PAUSE_REASON && extra ? `${label}: ${extra}` : label;
}

// Valor do campo no chamado lido do Zammad (a busca devolve os campos próprios junto). Vazio ou ausente = "".
export function pauseReasonOf(ticket: object, field: string): string {
  const value = (ticket as Record<string, unknown>)[field];
  return typeof value === "string" ? value.trim() : "";
}
