import { resolveRequester } from "../../shared/requester";
import { searchRequesters } from "./service";
import type { SearchRequestersResult } from "./types";

export async function searchRequestersHandler(term: string): Promise<SearchRequestersResult> {
  const requester = await resolveRequester();
  if (!requester.success) return requester;
  return searchRequesters(requester.data, term);
}
