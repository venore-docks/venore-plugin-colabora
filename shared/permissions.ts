// - tickets: usar o Colabora (abrir/acompanhar chamados; agentes e gestores também). Dar ao papel dos
//   colaboradores em /admin/rbac.
// - settingsManage: administrar. Também autoriza gravar o setting `colabora.*` no core
//   (permissionsToWriteSetting aceita `<namespace>.settings.manage`).
//
// COMPATIBILIDADE: o plugin se chamava `zammad` até a v0.5. Quem já tinha o papel com `zammad.tickets`
// (ou `zammad.settings.manage`) continua autorizado, para a troca de chave não derrubar ninguém. Remover o
// legado quando todos os papéis tiverem sido regravados com as permissões `colabora.*`.
// - actAs: "agir como" — escrever no Zammad em nome de outra pessoa (ver shared/act-as.ts). Separada de
//   settingsManage de propósito: dar só a quem testa o fluxo. Superadmin tem por padrão.
export const COLABORA_PERMISSIONS: { tickets: string[]; settingsManage: string[]; actAs: string[] } = {
  tickets: ["colabora.tickets", "zammad.tickets"],
  settingsManage: ["colabora.settings.manage", "zammad.settings.manage"],
  actAs: ["colabora.act-as"],
};

export const WIZARD_SETTING_KEY = "colabora.wizard";
// Grupos de pessoas (ids de usuário do Venore por grupo). Leitura pública no core: nunca nome/e-mail.
export const GROUPS_SETTING_KEY = "colabora.groups";
// Regras de "chamado de teste" (v1.22.0; shared/test-tickets.ts). Leitura pública no core: só ids, tags e números.
export const TEST_RULES_SETTING_KEY = "colabora.test-rules";
// Setting onde a configuração ficava antes da troca de chave: lida só como reserva (ver wizard-config.ts).
export const LEGACY_WIZARD_SETTING_KEY = "zammad.wizard";
// Avisos push ligados/desligados por situação (v1.32.0; shared/push-config.ts). Leitura pública no core: só tipos de aviso.
export const PUSH_SETTING_KEY = "colabora.push";
// Conta do Zammad que lê os números do Relatório Geral (v1.42.0; shared/report-reader.ts). Leitura pública no core: só um e-mail de conta de serviço.
export const REPORT_READER_SETTING_KEY = "colabora.report-reader";
