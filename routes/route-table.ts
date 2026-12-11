import { asPluginMetadata, asPluginPage, type PluginRouteTable } from "@venore/plugin-sdk";
import AdminPage from "./admin/page";
import AdminAppPage from "./admin/app/page";
import AdminGroupPage from "./admin/grupos/detalhe-page";
import AdminGroupsPage from "./admin/grupos/page";
import AdminSectorEditPage from "./admin/setores/editar-page";
import AdminSectorsPage from "./admin/setores/page";
import AdminTestsPage from "./admin/testes/page";
import AdminReportsPage from "./admin/relatorios/page";
import AdminTvsPage from "./admin/tvs/page";
import AdminNotificationsPage from "./admin/notificacoes/page";
import AdminTextsPage from "./admin/textos/page";
import { getAppIcon } from "./api/app-icon";
import { getAppManifest } from "./api/app-manifest";
import { getTicketAttachment } from "./api/attachment";
import { getTvBoardRoute, getTvTicketRoute, postTvPair } from "./api/tv";
import { postZammadWebhook } from "./api/zammad-webhook";
import { appMetadata } from "./app/metadata";
import ColaboraTvPage, { tvMetadata } from "./tv/page";
import { appEntries, portalEntries } from "./entries";
import { legacyApp, legacyPortal } from "./legacy";
import { TicketSidebar } from "./views/ticket-sidebar";

// Cada tela existe nas DUAS superfícies, com o mesmo desenho de caminho:
//   portal /colabora/…           dentro da casca do Venore Docks (área `public`, caminho completo)
//   app    /ext/colabora/app/…   PWA própria, sem a casca (área `standalone`, servida pelo dispatcher /ext)
// Primeiro match vence: segmentos fixos antes de `:param`.
const app = { generateMetadata: asPluginMetadata(appMetadata) };

export const colaboraRouteTable: PluginRouteTable = {
  admin: [
    { pattern: "", Component: asPluginPage(AdminPage) },
    { pattern: "setores", Component: asPluginPage(AdminSectorsPage) },
    { pattern: "setores/:groupId", Component: asPluginPage(AdminSectorEditPage) },
    { pattern: "grupos", Component: asPluginPage(AdminGroupsPage) },
    { pattern: "grupos/:groupId", Component: asPluginPage(AdminGroupPage) },
    { pattern: "app", Component: asPluginPage(AdminAppPage) },
    { pattern: "textos", Component: asPluginPage(AdminTextsPage) },
    { pattern: "notificacoes", Component: asPluginPage(AdminNotificationsPage) },
    { pattern: "testes", Component: asPluginPage(AdminTestsPage) },
    { pattern: "tvs", Component: asPluginPage(AdminTvsPage) },
    { pattern: "relatorios", Component: asPluginPage(AdminReportsPage) },
  ],
  public: [
    { pattern: "colabora", Component: asPluginPage(portalEntries.Home) },
    { pattern: "colabora/meus", Component: asPluginPage(portalEntries.Mine) },
    { pattern: "colabora/novo", Component: asPluginPage(portalEntries.New) },
    { pattern: "colabora/atribuidos", Component: asPluginPage(portalEntries.Assigned) },
    { pattern: "colabora/fila", Component: asPluginPage(portalEntries.Queue) },
    { pattern: "colabora/equipe", Component: asPluginPage(portalEntries.Team) },
    { pattern: "colabora/equipe/:agentId", Component: asPluginPage(portalEntries.TeamAgent) },
    { pattern: "colabora/tempos", Component: asPluginPage(portalEntries.Timers) },
    { pattern: "colabora/relatorio", Component: asPluginPage(portalEntries.Report) },
    { pattern: "colabora/chamado/id/:ticketId", Component: asPluginPage(portalEntries.TicketById) },
    { pattern: "colabora/chamado/:ticketNumber", Component: asPluginPage(portalEntries.Ticket) },
    // Aba Planner: telas do plugin Planner (opcional) na moldura do Colabora.
    { pattern: "colabora/planner", Component: asPluginPage(portalEntries.Planner) },
    { pattern: "colabora/planner/:planId", Component: asPluginPage(portalEntries.PlannerPlan) },
    // Endereços antigos (/chamados…): redirecionam.
    { pattern: "chamados", Component: asPluginPage(legacyPortal.Home) },
    { pattern: "chamados/novo", Component: asPluginPage(legacyPortal.New) },
    { pattern: "chamados/:ticketId", Component: asPluginPage(legacyPortal.Ticket) },
  ],
  // Barra contextual do chamado no portal (desktop): as propriedades saem da coluna principal, que fica só com a
  // conversa. Casada pelo dispatcher único do slot @sidebarContextual do core.
  sidebarContextual: [{ pattern: "colabora/chamado/:ticketNumber", Component: asPluginPage(TicketSidebar) }],
  standalone: [
    { pattern: "colabora/app", Component: asPluginPage(appEntries.Home), ...app },
    { pattern: "colabora/app/meus", Component: asPluginPage(appEntries.Mine), ...app },
    { pattern: "colabora/app/novo", Component: asPluginPage(appEntries.New), ...app },
    { pattern: "colabora/app/atribuidos", Component: asPluginPage(appEntries.Assigned), ...app },
    { pattern: "colabora/app/fila", Component: asPluginPage(appEntries.Queue), ...app },
    { pattern: "colabora/app/equipe", Component: asPluginPage(appEntries.Team), ...app },
    { pattern: "colabora/app/equipe/:agentId", Component: asPluginPage(appEntries.TeamAgent), ...app },
    { pattern: "colabora/app/tempos", Component: asPluginPage(appEntries.Timers), ...app },
    { pattern: "colabora/app/relatorio", Component: asPluginPage(appEntries.Report), ...app },
    { pattern: "colabora/app/chamado/id/:ticketId", Component: asPluginPage(appEntries.TicketById), ...app },
    { pattern: "colabora/app/chamado/:ticketNumber", Component: asPluginPage(appEntries.Ticket), ...app },
    { pattern: "colabora/app/planner", Component: asPluginPage(appEntries.Planner), ...app },
    { pattern: "colabora/app/planner/:planId", Component: asPluginPage(appEntries.PlannerPlan), ...app },
    // Quadro do setor para TV (v1.39.0): sem login de pessoa, entra por PIN.
    { pattern: "colabora/app/tv", Component: asPluginPage(ColaboraTvPage), generateMetadata: asPluginMetadata(tvMetadata) },
    // App instalado antes do Colabora (start_url /ext/zammad/app): redireciona.
    { pattern: "zammad/app", Component: asPluginPage(legacyApp.Home) },
    { pattern: "zammad/app/novo", Component: asPluginPage(legacyApp.New) },
    { pattern: "zammad/app/chamado/:ticketId", Component: asPluginPage(legacyApp.Ticket) },
  ],
  api: [
    {
      pattern: "tickets/:ticketId/articles/:articleId/attachments/:attachmentId",
      handlers: { GET: getTicketAttachment },
    },
    // Público (o navegador busca o manifest e o ícone sem cookies).
    { pattern: "app/manifest", handlers: { GET: getAppManifest } },
    { pattern: "app/icon", handlers: { GET: getAppIcon } },
    // TV: PÚBLICAS no roteador; cada uma confere o aparelho pareado (cookie do PIN) ou o PIN.
    { pattern: "tv/pair", handlers: { POST: postTvPair } },
    { pattern: "tv/board", handlers: { GET: getTvBoardRoute } },
    { pattern: "tv/ticket", handlers: { GET: getTvTicketRoute } },
    // Webhook do Zammad (avisos push). Público, mas só aceita corpo assinado (COLABORA_WEBHOOK_SECRET).
    { pattern: "webhook/zammad", handlers: { POST: postZammadWebhook } },
  ],
};
