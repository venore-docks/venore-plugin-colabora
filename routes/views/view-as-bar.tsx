import { getRoleView, getViewAsStatus } from "../../index";
import { RoleViewSwitch } from "./role-view-switch";
import { ViewAsControls } from "./view-as-controls";

// Lê o estado do "ver como" por conta própria (não depende do viewer): a faixa com "Sair" aparece mesmo quando
// a tela falhou — por exemplo, a pessoa vista não tem conta no Zammad.
export async function ViewAsBar({ showPicker, homeHref }: { showPicker: boolean; homeHref: string }) {
  const [status, roleView] = await Promise.all([getViewAsStatus(), getRoleView()]);
  if (!status.success) return null;
  const { canViewAs, canActAs, target } = status.data;
  if (!target && !(canViewAs && showPicker)) return null;
  // O seletor de papel é do próprio admin: some enquanto ele vê como outra pessoa.
  const roleSwitch = !target && roleView.success && roleView.data.canChoose ? <RoleViewSwitch role={roleView.data.role} /> : null;
  return (
    <>
      {roleSwitch}
      <ViewAsControls target={target} canPick={canViewAs} canAct={canActAs} homeHref={homeHref} />
    </>
  );
}
