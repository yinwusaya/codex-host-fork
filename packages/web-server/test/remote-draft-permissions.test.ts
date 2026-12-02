import assert from "node:assert/strict";
import { it } from "node:test";
import type { RemoteSessionOperation } from "@codexhost/shared-contracts";
import { RemoteProjectDraft } from "../src/remote-project-draft.ts";

it("advertises remote Codex draft permissions and forwards only an explicit allowed mode", async () => {
  const target = { hostId: "remote-peer:fixture", cwd: "/fixture/project", epoch: "one" };
  const draft = new RemoteProjectDraft("workspace", "project", target, "Project");
  const inspection = {
    status: "ready",
    catalog: { models: [{ ref: { id: "native" }, label: "Native" }], thinkingOptions: [] },
    permissionModes: {
      defaultModeId: ":read-only",
      modes: [
        { id: ":read-only", label: "Read only" },
        { id: ":workspace", label: "Workspace" },
      ],
    },
    capabilities: {
      configuration: { selectModel: true, selectThinkingOption: false, selectPermissionMode: true },
      history: { fork: false, forkAcrossCwd: false, rollbackLastTurn: false },
    },
  };
  const call = async (operation: RemoteSessionOperation) =>
    operation.kind === "projectHarnesses" ? [] : inspection;
  await draft.loadPermissions(call, async () => inspection);

  const start = { kind: "startSelected", ...target, model: "native", harnessId: "codex" };
  assert.equal(draft.summary().projections.values.nativePermissions?.selectable, true);
  assert.equal(draft.summary().projections.values.permissions.currentValue, "");
  assert.deepEqual(await draft.startOperation(call), start);

  assert.throws(() => draft.selectPermission(":danger-full-access"), /available remote permission/);
  draft.selectPermission(":workspace");
  assert.equal(draft.summary().projections.values.permissions.currentValue, ":workspace");
  assert.deepEqual(await draft.startOperation(call), { ...start, permissionModeId: ":workspace" });
});
