import { listTvScreensHandler } from "../../../features/manage-tv-screens/handler";
import { AdminShell, LoadError, SectionHeader, guardAdmin } from "../admin-shell";
import { TvScreensManager } from "./tv-screens-manager";

// Telas de TV (v1.39.0): o quadro do setor em tela cheia, que entra por PIN (/ext/colabora/app/tv).
export default async function ColaboraAdminTvsPage() {
  const denied = await guardAdmin();
  if (denied) return denied;
  const result = await listTvScreensHandler();
  if (!result.success) return <LoadError message={result.error.message} />;
  return (
    <AdminShell>
      <section className="space-y-4">
        <SectionHeader
          title="TVs"
          description="Cada tela de TV mostra os chamados de um ou mais setores, só para leitura. Na TV, abra /ext/colabora/app/tv e digite o PIN da tela. O PIN aparece uma única vez, ao criar ou renovar."
        />
        <TvScreensManager overview={result.data} />
      </section>
    </AdminShell>
  );
}
