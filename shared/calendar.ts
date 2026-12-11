import "server-only";
import { FALLBACK_CALENDAR, toBusinessCalendar, type BusinessCalendar, type ZammadCalendar } from "./business-hours";
import { failure } from "./results";
import { sharedSwrCache } from "./snapshot-cache";
import { zammadRequest } from "./zammad-client";

// Calendário de atendimento = o calendário PADRÃO do Zammad (GET /calendars; na FEM, "Horário comercial FEM").
// Muda raramente: cache por processo, fresco por 1 h e, até 6 h, entregue na hora enquanto atualiza em segundo plano. Sem resposta do Zammad (ou sem permissão admin.calendar no token),
// vale o calendário de reserva (seg–sex 9h–17h) e o log avisa uma vez. Feriados do plugin Calendários entram na
// etapa das horas úteis (fonte opcional).
const calendarCache = sharedSwrCache<BusinessCalendar>("calendar", { freshMs: 60 * 60 * 1000, staleMs: 6 * 60 * 60 * 1000 });
let warned = false;

export async function loadBusinessCalendar(): Promise<BusinessCalendar> {
  // O calendário de reserva nunca vai para o cache: a próxima leitura tenta o Zammad de novo.
  const cached = await calendarCache.get("default", async () => {
    const result = await zammadRequest<ZammadCalendar[]>("calendars");
    const list = result.success && Array.isArray(result.data) ? result.data : [];
    const raw = list.find((calendar) => calendar.default) ?? list[0];
    return raw ? { success: true, data: toBusinessCalendar(raw) } : failure("calendar_unavailable", "Calendário do Zammad indisponível.");
  });
  if (cached.success) return cached.data;
  if (!warned) {
    console.warn("[colabora] calendario do Zammad indisponivel; usando seg-sex 9h-17h");
    warned = true;
  }
  return FALLBACK_CALENDAR;
}
