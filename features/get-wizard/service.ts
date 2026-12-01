import { ATTACHMENT_LIMITS } from "../../shared/answers";
import type { AudienceViewer } from "../../shared/audience";
import { managedGroupsFor } from "../../shared/directory";
import { buildSectorForms } from "../../shared/form";
import type { Requester } from "../../shared/requester";
import { loadSchema } from "../../shared/schema";
import { readWizardConfig } from "../../shared/wizard-config";
import type { GetWizardResult } from "./types";

// Só devolve os setores da audiência de quem pede (grupos de pessoas); admin do plugin vê todos (prévia).
export async function getWizard(requester: Requester, viewer: AudienceViewer): Promise<GetWizardResult> {
  const schema = await loadSchema();
  if (!schema.success) return schema;
  const [config, managed] = await Promise.all([readWizardConfig(), managedGroupsFor(requester)]);
  const { sectors, rules } = buildSectorForms(schema.data, config, { roleIds: requester.zammadUser.role_ids, viewer });
  return {
    success: true,
    data: {
      intro: config.intro,
      sectors,
      rules,
      limits: ATTACHMENT_LIMITS,
      // Setores que a pessoa atende (e que estão no wizard): só neles ela escolhe outra pessoa como solicitante.
      openForOthersGroupIds: managed.filter((groupId) => sectors.some((sector) => sector.groupId === groupId)),
    },
  };
}
