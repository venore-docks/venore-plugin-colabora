import { runActAs } from "../../shared/act-as-server";
import { resolveRequester } from "../../shared/requester";
import { createChildTicket } from "./service";
import type { CreateChildTicketInput, CreateChildTicketResult } from "./types";

// Chamado filho = chamado NOVO (e vincula ao pai): no "agir como", bloqueado como a criação comum.
export async function createChildTicketHandler(input: CreateChildTicketInput): Promise<CreateChildTicketResult> {
  const requester = await resolveRequester({ write: true });
  if (!requester.success) return requester;
  const { parentId, mode, groupId, ownerId, title } = input;
  return runActAs(requester.data, { kind: "create-child-ticket", ticketId: null, input: { parentId, mode, groupId, ownerId, title } }, () =>
    createChildTicket(requester.data, input),
  );
}
