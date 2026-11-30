import type { OperationResult } from "@venore/plugin-sdk";

// "Ver como": admin do Colabora vê as telas como outra pessoa ("read", só leitura) ou age em nome dela ("act",
// "agir como", com `colabora.act-as`). Ver shared/view-as.ts e shared/act-as.ts.
export type ViewAsMode = "read" | "act";
export type ViewAsPerson = { id: string; name: string | null; email: string; hasAccess: boolean };
export type ViewAsActive = ViewAsPerson & { mode: ViewAsMode; adminName: string; expiresAt: string };
export type ViewAsStatus = { canViewAs: boolean; canActAs: boolean; target: ViewAsActive | null };

export type GetViewAsStatusResult = OperationResult<ViewAsStatus>;
export type SearchViewAsTargetsResult = OperationResult<ViewAsPerson[]>;
export type StartViewAsResult = OperationResult<ViewAsPerson & { mode: ViewAsMode }>;
export type StopViewAsResult = OperationResult<null>;
