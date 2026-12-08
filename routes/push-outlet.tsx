import type { ReactNode } from "react";
import { getCurrentUser } from "@venore/plugin-sdk/auth";
import { authorizeActor } from "@venore/plugin-sdk/rbac";
import { PushToggle } from "@venore/plugin-sdk/ui";
import { isNotificationsEnabled } from "@venore/plugin-sdk/notifications";
import { isWebPushEnabled } from "@venore/plugin-sdk/web-push";
import { COLABORA_PERMISSIONS } from "../shared/permissions";

// "Ativar avisos" no pé do menu principal (outlet `rail.bottom`: barra lateral no computador, gaveta do menu no
// celular), v1.20.0. Só para quem usa o Colabora, com o push configurado no servidor (chaves VAPID). O botão some
// sozinho no navegador sem suporte (ex.: Safari do iPhone fora do app instalado).
export async function renderPushOutlet(): Promise<ReactNode | null> {
  if (!isWebPushEnabled() || !(await isNotificationsEnabled())) return null;
  const current = await getCurrentUser();
  if (!current.success || !current.data) return null;
  if (!(await authorizeActor(COLABORA_PERMISSIONS.tickets)).authorized) return null;
  return (
    <div className="px-2 pb-2">
      <PushToggle variant="nav" />
    </div>
  );
}
