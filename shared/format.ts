// Formatação compartilhada de textos que aparecem em várias telas. Puro: testado em format.test.ts.

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

// Tempo decorrido, SEMPRE na mesma forma (idade do chamado, "esperando há…", "mais antigo há…"):
// "agora há pouco", "há 12 min", "há 3 h", "há 7 d".
export function elapsedLabel(ms: number): string {
  const diff = Math.max(0, ms);
  if (diff < MINUTE_MS) return "agora há pouco";
  if (diff < HOUR_MS) return `há ${Math.floor(diff / MINUTE_MS)} min`;
  if (diff < DAY_MS) return `há ${Math.floor(diff / HOUR_MS)} h`;
  return `há ${Math.floor(diff / DAY_MS)} d`;
}

export function elapsedSince(iso: string, now: Date = new Date()): string {
  const time = Date.parse(iso);
  return elapsedLabel(Number.isNaN(time) ? 0 : now.getTime() - time);
}

// "4,2 d" / "5,3 h" para uma duração de segundos, na unidade escolhida (`daySeconds` = a jornada útil ou 24 h).
export function decimalLabel(value: number): string {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: value < 10 ? 1 : 0 });
}

export function durationLabel(seconds: number, daySeconds: number): string {
  return seconds >= daySeconds ? `${decimalLabel(seconds / daySeconds)} d` : `${decimalLabel(seconds / 3600)} h`;
}

// A mesma duração em horas E em dias, quando passa de um dia: "9,3 h úteis" ou "14 h úteis (cerca de 1,8 dia útil)".
// Gráfico (em horas) e texto falam a mesma unidade: o texto nunca troca por dias sem dizer as horas.
export function hoursWithDays(seconds: number, daySeconds: number, basis: "uteis" | "corrido"): string {
  const hours = `${decimalLabel(seconds / 3600)} h ${basis === "uteis" ? "úteis" : "corridas"}`;
  if (seconds < daySeconds) return hours;
  const days = Math.round((seconds / daySeconds) * 10) / 10;
  const word = basis === "uteis" ? (days === 1 ? "dia útil" : "dias úteis") : days === 1 ? "dia corrido" : "dias corridos";
  return `${hours} (cerca de ${decimalLabel(days)} ${word})`;
}

// O Zammad guarda o setor como "Pai::Filho"; a pessoa vê "Pai > Filho", sempre assim (nunca o separador cru).
export function formatGroupName(name: string): string {
  return name
    .split("::")
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" > ");
}

// A tela diz "chamado", nunca "ticket": textos que vêm do Zammad (nota do grupo, nome do campo) passam por aqui.
// Troca só a palavra inteira e mantém a caixa ("Tickets" → "Chamados", "TICKET" → "CHAMADO").
export function chamadoWording(text: string): string {
  return text.replace(/\b(ticket)(s?)\b/gi, (_, word: string, plural: string) => {
    const target = `chamado${plural ? "s" : ""}`;
    if (word === word.toUpperCase()) return target.toUpperCase();
    return word[0] === "T" ? target[0].toUpperCase() + target.slice(1) : target;
  });
}

// "1 - Baixa", "2 Normal", "3. Alta" → "Baixa", "Normal", "Alta" (o número é só a ordem no Zammad).
export function stripLeadingNumber(label: string): string {
  const text = label.replace(/^\d+\s*[-–—.)]?\s*/, "").trim();
  return text || label;
}

// Só tira o número quando TODAS as opções o têm (uma lista que mistura não é uma lista numerada).
export function stripNumbersFromOptions<T extends { label: string }>(options: readonly T[]): T[] {
  const numbered = options.length > 0 && options.every((option) => /^\d+\s*[-–—.)]?\s+\S/.test(option.label));
  return numbered ? options.map((option) => ({ ...option, label: stripLeadingNumber(option.label) })) : [...options];
}
