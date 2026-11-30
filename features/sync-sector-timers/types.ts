import type { OperationResult } from "@venore/plugin-sdk";

export type SyncSectorTimersInput = { groupId?: number };
// `synced`: chamados registrados agora; `failed`: o Zammad não respondeu; `remaining`: ainda sem registro (clique de novo).
export type SyncSectorTimersOutcome = { synced: number; failed: number; remaining: number };
export type SyncSectorTimersResult = OperationResult<SyncSectorTimersOutcome>;
