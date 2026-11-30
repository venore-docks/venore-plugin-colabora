import type { PluginContributions } from "@venore/plugin-sdk";
import { colaboraBreadcrumbSegments } from "./breadcrumbs";
import { APP_BASE, LEGACY_APP_BASE } from "./shared/routes";

export const colaboraContributions: PluginContributions = {
  breadcrumbSegments: colaboraBreadcrumbSegments,
  // "Ativar avisos" (push) no pé do menu principal (v1.20.0). Import preguiçoso pelo mesmo motivo do defaultName.
  outlets: [
    {
      key: "push-toggle",
      outlet: "rail.bottom",
      areas: ["public"],
      render: async () => (await import("./routes/push-outlet")).renderPushOutlet(),
    },
  ],
  // App instalável (PWA) do Colabora: o core publica manifest, ícone e convite nas páginas de /ext/colabora/app e o
  // admin liga, dá nome e ícone em Configurações → Apps instaláveis. Ligado por padrão (já era instalável antes).
  installableApps: [
    {
      key: "app",
      label: "Colabora — chamados",
      description: "Abra, acompanhe e responda chamados. A equipe atende e a gestão aloca.",
      startUrl: `${APP_BASE}?origem=pwa`,
      paths: [APP_BASE, LEGACY_APP_BASE],
      categories: ["business", "productivity"],
      shortcuts: [{ name: "Abrir chamado", shortName: "Novo", url: `${APP_BASE}/novo` }],
      defaultEnabled: true,
      // Nome que o admin já tinha dado no Colabora ("App no celular"), até ser trocado em Apps instaláveis.
      // Import preguiçoso: contributions.ts entra em vários registros do core e não deve puxar a cadeia de settings.
      defaultName: async () => {
        const { readWizardConfig } = await import("./shared/wizard-config");
        return (await readWizardConfig()).appName;
      },
    },
  ],
};
