import { listReportAccessHandler } from "../../../features/manage-report-access/handler";
import { AdminShell, LoadError, SectionHeader, guardAdmin } from "../admin-shell";
import { ReportAccessManager } from "./report-access-manager";

// Relatório Geral (v1.42.0): quem vê a Visão da direção sem ser Diretor Geral no Zammad (e até sem conta no Zammad).
// A flag não altera nada no Zammad. Os números vêm da conta da integração, que precisa enxergar os setores.
export default async function ColaboraAdminReportsPage() {
  const denied = await guardAdmin();
  if (denied) return denied;

  const result = await listReportAccessHandler();
  if (!result.success) return <LoadError message={result.error.message} />;

  return (
    <AdminShell>
      <section className="space-y-4">
        <SectionHeader
          title="Relatório Geral"
          description="Quem tem a flag Relatório Geral abre a Visão da direção (só números por setor, nenhum chamado individual), mesmo sem o papel Diretor Geral e mesmo sem conta no Zammad. O Diretor Geral continua vendo como sempre."
        />
        <ReportAccessManager data={result.data} />
      </section>
    </AdminShell>
  );
}
