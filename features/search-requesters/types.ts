import type { OperationResult } from "@venore/plugin-sdk";
import type { RequesterOption } from "../../shared/requester-choice";

export type { RequesterOption };
export type SearchRequestersResult = OperationResult<RequesterOption[]>;
