import { index, integer, jsonb, pgSchema, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

// Banco do Colabora (schema Postgres `colabora`, v1.13.0). O Zammad continua a fonte da verdade do ESTADO ATUAL de
// cada chamado; aqui fica o que o Zammad não guarda do jeito que o plugin precisa: os eventos de estado (para medir
// tempo por etapa), os intervalos já calculados e as anotações que são só do plugin. Nada de dados pessoais: ids
// do Zammad (chamado, estado, grupo, agente) e o id da conta do portal de quem agiu.
// Um plugin nunca referencia o schema de outro: ids de usuário são texto solto, sem FK.

export const colaboraSchema = pgSchema("colabora");

// Evento de um chamado vindo do Zammad: uma entrada do histórico (`ticket_history`) ou um aviso do webhook.
// `event_id` é a chave natural ("history:<id>", "webhook:<id>"…) e é ÚNICO: o mesmo evento recebido de novo (webhook
// repetido, conferência que relê o histórico) não duplica. Fora de ordem não importa: os intervalos são recalculados
// a partir de todos os eventos do chamado, pela data.
export const colTicketEvents = colaboraSchema.table(
  "ticket_events",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    eventId: text("event_id").notNull(),
    ticketId: integer("ticket_id").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    // Retrato do chamado logo depois do evento (o que se souber; null = não informado pelo evento).
    stateId: integer("state_id"),
    stateName: text("state_name"),
    groupId: integer("group_id"),
    ownerId: integer("owner_id"),
    motivoPausa: text("motivo_pausa"),
    // "history" | "webhook" | "plugin"
    source: text("source").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("col_ticket_events_event_uidx").on(table.eventId), index("col_ticket_events_ticket_idx").on(table.ticketId, table.occurredAt)],
);

// Tempo que o chamado passou num estado: começa num evento (`event_id`, único) e termina no evento seguinte
// (`ended_at` null = é o estado atual). `corrido_s` = tempo de relógio; `uteis_s` = só o expediente do calendário do
// Zammad. `motivo_pausa` é o retrato do motivo naquele intervalo (o Zammad esvazia o campo ao retomar).
// `nota_plugin` = anotação do plugin que vale para o intervalo (ex.: "interrompido por #1234").
export const colTicketIntervals = colaboraSchema.table(
  "ticket_intervals",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ticketId: integer("ticket_id").notNull(),
    stateId: integer("state_id").notNull(),
    stateName: text("state_name").notNull(),
    groupId: integer("group_id"),
    agentId: integer("agent_id"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    motivoPausa: text("motivo_pausa"),
    notaPlugin: text("nota_plugin"),
    corridoS: integer("corrido_s"),
    uteisS: integer("uteis_s"),
    eventId: text("event_id").notNull(),
  },
  (table) => [
    uniqueIndex("col_ticket_intervals_event_uidx").on(table.eventId),
    index("col_ticket_intervals_ticket_idx").on(table.ticketId, table.startedAt),
    index("col_ticket_intervals_agent_idx").on(table.agentId, table.endedAt),
  ],
);

// Anotação só do plugin (não vai para o Zammad). `kind`: "interrupted" = pausado automaticamente porque o responsável
// iniciou outro chamado (`related_ticket_id`/`related_number`); "planner" = evento do plugin Planner (planner criado,
// tarefa ligada/desligada/concluída…), mostrado no Histórico do chamado. `actor_id` = conta do portal de quem agiu e
// `actor_name` o nome dela naquele momento (o Histórico mostra "por Fulano" sem outra leitura).
export const colPluginNotes = colaboraSchema.table(
  "plugin_notes",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ticketId: integer("ticket_id").notNull(),
    kind: text("kind").notNull(),
    note: text("note").notNull(),
    relatedTicketId: integer("related_ticket_id"),
    relatedNumber: text("related_number"),
    actorId: text("actor_id"),
    actorName: text("actor_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("col_plugin_notes_ticket_idx").on(table.ticketId, table.createdAt)],
);

// Último retrato de cada chamado que já gerou avisos push (v1.20.0): estado, responsável e o maior id de artigo visto.
// O aviso sai da DIFERENÇA entre este retrato e o chamado atual (webhook do Zammad ou escrita feita pelo portal), e o
// retrato é trocado logo em seguida: o mesmo evento recebido de novo não avisa duas vezes.
export const colPushState = colaboraSchema.table("push_state", {
  ticketId: integer("ticket_id").primaryKey(),
  stateName: text("state_name"),
  ownerId: integer("owner_id"),
  lastArticleId: integer("last_article_id").notNull().default(0),
  // Setor do retrato: chamado transferido já em Novo avisa os gestores do setor novo (v1.36.0).
  groupId: integer("group_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Número → id de cada chamado criado pelo portal (v1.38.1). A URL do chamado leva o NÚMERO, mas a busca do Zammad que o
// converte em id é indexada depois da criação: nos primeiros segundos ela volta vazia. O par gravado aqui cobre esse
// intervalo; quem pode ver o chamado continua sendo decidido pelo Zammad na leitura por id.
export const colTicketNumbers = colaboraSchema.table("ticket_numbers", {
  number: text("number").primaryKey(),
  ticketId: integer("ticket_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Telas de TV (v1.39.0): o quadro do setor em tela cheia (/ext/colabora/app/tv), sem login de pessoa. A TV entra com um
// PIN de 6 dígitos. O PIN nunca é guardado em claro (só o hash com sal) e é mostrado UMA vez, ao criar ou renovar.
// `owner_email`: de quem o plugin lê os chamados (o Zammad só devolve o que a pessoa enxerga); `group_ids`: os setores
// mostrados. Settings são de leitura pública, por isso isto mora no banco.
export const colTvScreens = colaboraSchema.table("tv_screens", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull(),
  groupIds: jsonb("group_ids").$type<number[]>().notNull(),
  ownerEmail: text("owner_email").notNull(),
  ownerActorId: text("owner_actor_id").notNull(),
  pinSalt: text("pin_salt").notNull(),
  pinHash: text("pin_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  pinChangedAt: timestamp("pin_changed_at", { withTimezone: true }).notNull().defaultNow(),
});

// Aparelhos pareados: cada um tem um token aleatório (só o hash fica aqui). Renovar o PIN ou "desconectar aparelhos"
// apaga as sessões da tela; apagar a tela apaga tudo (cascata).
export const colTvSessions = colaboraSchema.table(
  "tv_sessions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    screenId: text("screen_id")
      .notNull()
      .references(() => colTvScreens.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("col_tv_sessions_token_uidx").on(table.tokenHash), index("col_tv_sessions_screen_idx").on(table.screenId)],
);

// Quem tem a flag "Relatório Geral" (v1.42.0): vê a Visão da direção mesmo sem o papel Diretor Geral e até sem conta no
// Zammad. Os números são lidos pela conta da integração (shared/report-reader.ts). `actor_id` é o id do usuário no portal;
// e-mail e nome ficam aqui só para a tela de administração listar sem consultar o cadastro a cada abertura.
export const colReportViewers = colaboraSchema.table("report_viewers", {
  actorId: text("actor_id").primaryKey(),
  email: text("email").notNull(),
  name: text("name"),
  addedBy: text("added_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
