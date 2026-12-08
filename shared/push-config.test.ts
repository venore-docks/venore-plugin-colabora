import { describe, expect, it } from "vitest";
import { filterByPushConfig, isPushKindEnabled, parsePushConfig } from "./push-config";
import type { PushMessage } from "./push-diff";

const msg = (kind: PushMessage["kind"]): PushMessage => ({ recipientId: 1, kind, title: "t", body: "b", tag: "x" });

describe("push-config", () => {
  it("setting ausente ou corrompido liga tudo", () => {
    expect(parsePushConfig(undefined).disabled).toEqual([]);
    expect(parsePushConfig({ disabled: ["inexistente"] }).disabled).toEqual([]);
    expect(isPushKindEnabled(parsePushConfig(null), "queue")).toBe(true);
  });

  it("filtra só as situações desligadas", () => {
    const config = parsePushConfig({ disabled: ["queue", "queue", "internal_note"] });
    expect(config.disabled).toEqual(["queue", "internal_note"]);
    expect(filterByPushConfig([msg("queue"), msg("reply"), msg("internal_note")], config).map((m) => m.kind)).toEqual(["reply"]);
  });
});
