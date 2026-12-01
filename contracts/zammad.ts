// Formato cru da API REST do Zammad (7.x) — só os campos que o plugin usa.

export type ZammadGroup = {
  id: number;
  name: string;
  name_last?: string | null;
  parent_id: number | null;
  active: boolean;
  note?: string | null;
};

// `screens.create_middle["ticket.customer" | "ticket.agent" | "-all-"]` (`item_class` é layout, ignorado)
export type ZammadScreenConfig = { shown?: boolean; required?: boolean; null?: boolean; item_class?: string };

export type ZammadAttribute = {
  name: string;
  object: string;
  display: string;
  data_type: string;
  active: boolean;
  editable: boolean;
  position: number;
  data_option: Record<string, unknown>;
  screens: Record<string, Record<string, ZammadScreenConfig>>;
};

// Condição simples ({ "ticket.group_id": { operator: "is", value: ["6"] } }) — o modo "expert"
// ({ operator: "AND", conditions: [...] }) também é aceito pelo avaliador.
export type ZammadCondition = { operator: string; value?: unknown; name?: string; pre_condition?: string; conditions?: ZammadCondition[] };

export type ZammadWorkflow = {
  id: number;
  name: string;
  active: boolean;
  object: string;
  priority: number;
  stop_after_match?: boolean;
  preferences?: { screen?: string[] | string } | null;
  condition_selected?: Record<string, unknown> | null;
  condition_saved?: Record<string, unknown> | null;
  perform: Record<string, { operator: string | string[]; [key: string]: unknown }>;
};

export type ZammadSchema = {
  groups: ZammadGroup[];
  attributes: ZammadAttribute[];
  workflows: ZammadWorkflow[];
  fetchedAt: string;
};

export type ZammadUser = {
  id: number;
  email: string;
  firstname?: string | null;
  lastname?: string | null;
  role_ids: number[];
  active: boolean;
};

// /tickets/search?expand=true e /tickets/:id?expand=true — `group`/`state`/`priority` já vêm como nome.
export type ZammadExpandedTicket = {
  id: number;
  number: string;
  title: string;
  group: string;
  state: string;
  state_id: number;
  group_id: number;
  priority_id: number;
  priority?: string;
  owner_id: number | null;
  customer_id: number;
  created_at: string;
  updated_at: string;
  // Quem fez a última mudança (avisos push, v1.20.0: ninguém é avisado do que ele mesmo fez).
  updated_by_id?: number | null;
  last_contact_agent_at?: string | null;
  last_contact_customer_at?: string | null;
  // Resolvido pelo próprio solicitante na abertura (dica `dica_*` com Sim, v1.23.0). Ausente se o campo não existe no Zammad.
  resolvido_na_abertura?: boolean | null;
};

export type ZammadTicketState = { id: number; name: string; state_type_id: number; active: boolean };
export type ZammadTicketPriority = { id: number; name: string; active: boolean };

export type ZammadAttachment = {
  id: number;
  filename: string;
  size: string | number;
  preferences?: Record<string, unknown> | null;
};

// /ticket_articles/by_ticket/:id?expand=true
export type ZammadArticle = {
  id: number;
  ticket_id: number;
  type: string;
  sender: string;
  internal: boolean;
  from?: string | null;
  content_type: string;
  body: string;
  created_at: string;
  created_by_id: number;
  /** Pessoa em nome de quem o artigo foi escrito (chamado aberto pela equipe para outra pessoa); o Zammad o preenche. */
  origin_by_id?: number | null;
  attachments?: ZammadAttachment[];
};
