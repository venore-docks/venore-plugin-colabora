import type { OperationResult } from "@venore/plugin-sdk";
import type { WizardConfig } from "../../contracts/types";
import type { PushConfig } from "../../shared/push-config";
import type { TestRules } from "../../shared/test-tickets";

export type SaveGroupConfigInput = { groupId: number; config: unknown };
export type SaveIntroInput = { intro: string | null };
export type SaveAppNameInput = { appName: string | null };
export type SaveConfigResult = OperationResult<WizardConfig>;
export type ReloadSchemaResult = OperationResult<{ fetchedAt: string }>;
export type SavePushConfigInput = { config: unknown };
export type SavePushConfigResult = OperationResult<PushConfig>;
export type SaveTestRulesInput = { rules: unknown };
export type SaveTestRulesResult = OperationResult<TestRules>;
