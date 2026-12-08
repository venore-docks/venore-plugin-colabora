import { readPushConfig } from "../../../shared/push-config";
import { AdminShell, SectionHeader, guardAdmin } from "../admin-shell";
import { PushConfigForm } from "../push-config-form";

export default async function ColaboraAdminNotificationsPage() {
  const denied = await guardAdmin();
  if (denied) return denied;
  const config = await readPushConfig();
  return (
    <AdminShell>
      <section className="space-y-4">
        <SectionHeader title="Avisos" description="Quais situações enviam aviso no aparelho. Cada pessoa só recebe se ativou os avisos no próprio aparelho; o liga/desliga geral fica em Configurações → Notificações." />
        <PushConfigForm disabled={config.disabled} />
      </section>
    </AdminShell>
  );
}
