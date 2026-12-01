import { formatGroupName } from "../../../shared/format";
import { loadSchema } from "../../../shared/schema";
import { readTestRules } from "../../../shared/test-rules";
import { AdminShell, SectionHeader, guardAdmin } from "../admin-shell";
import { TestRulesForm } from "../test-rules-form";

// Chamados de teste (v1.22.0): o que fica fora das contas do Início do gestor e dos Tempos do setor. Nada é gravado nos
// chamados nem no banco: as regras valem a cada leitura (shared/test-tickets.ts).
export default async function ColaboraAdminTestsPage() {
  const denied = await guardAdmin();
  if (denied) return denied;

  const [rules, schema] = await Promise.all([readTestRules(), loadSchema()]);
  const groups = schema.success
    ? schema.data.groups
        .map((group) => ({ id: group.id, name: formatGroupName(group.name), active: group.active }))
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    : [];

  return (
    <AdminShell>
      <section className="space-y-4">
        <SectionHeader
          title="Chamados de teste"
          description="Chamados de teste ficam fora dos números e gráficos do Início do gestor e dos Tempos do setor. Continuam nas listas (Fila, Equipe, Atribuídos). Nada é alterado no Zammad: as regras valem a cada leitura e podem ser desfeitas a qualquer momento."
        />
        {!schema.success && <p className="text-sm text-destructive">Não foi possível ler os setores do Zammad agora. As outras regras podem ser editadas normalmente.</p>}
        <TestRulesForm rules={rules} groups={groups} />
      </section>
    </AdminShell>
  );
}
