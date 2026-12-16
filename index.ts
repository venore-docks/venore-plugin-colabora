export { colaboraBreadcrumbSegments } from "./breadcrumbs";

// Para o plugin Planner (dependência opcional dele, carregada por importActivePluginBarrel("colabora")): se quem está
// vendo é da equipe do chamado e quem pode receber tarefa; e a base do link do chamado no portal.
export { getPlannerTicketContextHandler as getPlannerTicketContext } from "./features/get-planner-context/handler";
export type { PlannerTicketContext } from "./features/get-planner-context/types";
// Chamados (por id) que quem está vendo pode abrir, com estado, responsável e prazo: o que o Planner mostra numa tarefa
// ligada a chamado. O que não volta é "Chamado restrito" lá. A busca do campo "Chamado" do Planner é `searchTickets`.
export { getPlannerTicketsHandler as getPlannerTickets } from "./features/get-planner-tickets/handler";
export type { PlannerTicketInfo } from "./features/get-planner-tickets/types";
// O Planner grava aqui os eventos dele que entram no Histórico do chamado (só no Colabora; nada vai ao Zammad).
export { recordPlannerEventHandler as recordPlannerEvent } from "./features/record-planner-event/handler";
// Quem pode abrir um chamado (e-mails), para o Planner decidir quem recebe aviso sobre ele. Nunca para exibir.
export { getPlannerTicketAudienceHandler as getPlannerTicketAudience } from "./features/get-planner-audience/handler";
export { PORTAL_TICKET_BASE } from "./shared/routes";

export { getWizardHandler as getWizard } from "./features/get-wizard/handler";
export { createTicketHandler as createTicket } from "./features/create-ticket/handler";
export { addTicketEquipmentHandler as addTicketEquipment, findEquipmentHandler as findEquipment } from "./features/ticket-equipment/handler";
export type { TicketEquipment } from "./contracts/types";
export { searchRequestersHandler as searchRequesters } from "./features/search-requesters/handler";
export { searchTicketsHandler as searchTickets } from "./features/search-tickets/handler";
export type { SearchHit, TicketFilter } from "./features/search-tickets/types";
export { changeRequesterHandler as changeRequester } from "./features/change-requester/handler";
export { transferSectorHandler as transferSector } from "./features/transfer-sector/handler";
export { listMyTicketsHandler as listMyTickets } from "./features/list-my-tickets/handler";
export { getTicketHandler as getTicket } from "./features/get-ticket/handler";
export { replyTicketHandler as replyTicket } from "./features/reply-ticket/handler";
export { changeTicketStateHandler as changeTicketState } from "./features/change-ticket-state/handler";
export { customerRespondHandler as customerRespond } from "./features/customer-respond/handler";
export { createChildTicketHandler as createChildTicket } from "./features/create-child-ticket/handler";
export { getChildFormHandler as getChildForm } from "./features/get-child-form/handler";
export { downloadAttachmentHandler as downloadAttachment } from "./features/download-attachment/handler";
export { listAgentTicketsHandler as listAgentTickets } from "./features/list-agent-tickets/handler";
export { agentUpdateTicketHandler as agentUpdateTicket } from "./features/agent-update-ticket/handler";
export { getAppViewerHandler as getAppViewer } from "./features/get-app-viewer/handler";
export { getTeamOverviewHandler as getTeamOverview } from "./features/get-team-overview/handler";
export { getSectorTimersHandler as getSectorTimers } from "./features/get-sector-timers/handler";
export { getDirectorReportHandler as getDirectorReport } from "./features/get-director-report/handler";
export { syncSectorTimersHandler as syncSectorTimers } from "./features/sync-sector-timers/handler";
export { getAdminOverviewHandler as getAdminOverview } from "./features/admin-overview/handler";
export {
  getViewAsStatusHandler as getViewAsStatus,
  searchViewAsTargetsHandler as searchViewAsTargets,
  startViewAsHandler as startViewAs,
  stopViewAsHandler as stopViewAs,
} from "./features/view-as/handler";
export { getRoleViewHandler as getRoleView, setRoleViewHandler as setRoleView } from "./features/role-view/handler";
export {
  saveGroupConfigHandler as saveGroupConfig,
  saveIntroHandler as saveIntro,
  saveAppNameHandler as saveAppName,
  reloadSchemaHandler as reloadSchema,
} from "./features/manage-config/handler";

export type {
  AgentControls,
  AgentPriorityOption,
  AgentStateOption,
  AnswerValue,
  AttachmentLimits,
  CreatedTicket,
  CustomerActionKey,
  CustomerActionOption,
  FlowStepKey,
  StaffFlowAction,
  TicketStateColor,
  FieldOption,
  FieldType,
  GroupWizardConfig,
  MessageRole,
  SectorForm,
  TicketAttachmentInfo,
  TicketDetail,
  TicketMessage,
  TicketStateTone,
  TicketSummary,
  WizardConfig,
  WizardData,
  WizardField,
  WizardStep,
} from "./contracts/types";
export type { GetWizardResult } from "./features/get-wizard/types";
export type { CreateTicketInput, CreateTicketResult, TicketAttachment } from "./features/create-ticket/types";
export type { RequesterOption, SearchRequestersResult } from "./features/search-requesters/types";
export type { ChangeRequesterInput, ChangeRequesterOutcome, ChangeRequesterResult } from "./features/change-requester/types";
export type { TransferSectorInput, TransferSectorOutcome, TransferSectorResult } from "./features/transfer-sector/types";
export type { ListMyTicketsResult } from "./features/list-my-tickets/types";
export type { GetTicketHandlerInput, GetTicketInput, GetTicketResult } from "./features/get-ticket/types";
export type { ReplyTicketInput, ReplyTicketResult } from "./features/reply-ticket/types";
export type { ChangeTicketStateInput, ChangeTicketStateResult } from "./features/change-ticket-state/types";
export type { CustomerRespondInput, CustomerRespondResult } from "./features/customer-respond/types";
export type { CreateChildTicketInput, CreateChildTicketResult } from "./features/create-child-ticket/types";
export type { ChildFormData, GetChildFormInput, GetChildFormResult } from "./features/get-child-form/types";
export type { ListAgentTicketsInput, ListAgentTicketsResult } from "./features/list-agent-tickets/types";
export type { GetTeamOverviewResult, TeamMember, TeamOverview } from "./features/get-team-overview/types";
export type { GetSectorTimersResult, SectorTimersInput, SectorTimersView } from "./features/get-sector-timers/types";
export type { DirectorReportData, DirectorReportInput, GetDirectorReportResult } from "./features/get-director-report/types";
export type { SyncSectorTimersInput, SyncSectorTimersOutcome, SyncSectorTimersResult } from "./features/sync-sector-timers/types";
export type { AppViewer, GetAppViewerResult } from "./features/get-app-viewer/types";
export type { ViewAsActive, ViewAsMode, ViewAsPerson, ViewAsStatus } from "./features/view-as/types";
export type { AgentUpdateInput, AgentUpdateOutcome, AgentUpdateResult } from "./features/agent-update-ticket/types";
export type { AttachmentStream, DownloadAttachmentInput, DownloadAttachmentResult } from "./features/download-attachment/types";
export type { AdminField, AdminOverview, AdminSector, ConnectionStatus, GetAdminOverviewResult } from "./features/admin-overview/types";
export type { ReloadSchemaResult, SaveAppNameInput, SaveConfigResult, SaveGroupConfigInput, SaveIntroInput } from "./features/manage-config/types";
