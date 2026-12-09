import { getRoleView, getViewAsStatus } from "../../index";
import { RoleViewSwitch } from "./role-view-switch";
import { ViewAsControls } from "./view-as-controls";

// Lê o estado do "ver como" por conta própria (não depende do viewer): a faixa com "Sair" aparece mesmo quando
// a tela falhou — por exemplo, a pessoa vista não tem conta no Zammad.
export async function ViewAsBar({ showPicker, homeHref }: { showPicker: boolean; homeHref: string }) {
  const [status, roleView] = await Promise.all([getViewAsStatus(), getRoleView()]);
  const viewAs = status.success ? status.data : null;
  const target = viewAs?.target ?? null;
  // O seletor de papel é do próprio admin: some enquanto ele vê como outra pessoa.
  const role = !target && roleView.success && roleView.data.canChoose ? roleView.data.role : undefined;
  const restricted = role === "manager" || role === "agent";
  const canPick = !!viewAs?.canViewAs && showPicker;

  // Visão restrita avisa em TODA tela (a pessoa precisa saber que está vendo menos); o seletor só no Início.
  const roleSwitch = role !== undefined && (restricted || showPicker) ? <RoleViewSwitch role={role} /> : null;
  if (!target && !canPick && !roleSwitch) return null;
  return (
    <>
      {restricted && roleSwitch}
      <ViewAsControls
        target={target}
        canPick={target ? !!viewAs?.canViewAs : canPick}
        canAct={!!viewAs?.canActAs}
        homeHref={homeHref}
        leading={restricted ? null : roleSwitch}
      />
    </>
  );
}
