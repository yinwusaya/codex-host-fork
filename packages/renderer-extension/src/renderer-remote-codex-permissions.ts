import { harnessIdSchema, type HostThreadId } from "@codexhost/shared-contracts";
import type { RendererModelClient } from "./renderer-model-client.js";
import type { RendererPermissionModeControlView } from "./renderer-permission-mode-picker.js";

interface Target {
  hostId: string;
  threadId: HostThreadId;
  client: Pick<RendererModelClient, "inspectHarness" | "selectThreadPermissionMode">;
}

function sameTarget(left: Target, right: Target | null | undefined): boolean {
  return (
    left.hostId === right?.hostId &&
    left.threadId === right.threadId &&
    left.client === right.client
  );
}

export function createRemoteCodexPermissions(resolve: () => Target | null, render: () => void) {
  let current: { target: Target; view: RendererPermissionModeControlView } | undefined;

  return {
    view(): RendererPermissionModeControlView | undefined {
      const target = resolve();
      if (!target) {
        current = undefined;
        return undefined;
      }
      if (current && sameTarget(target, current.target)) return current.view;
      const entry: NonNullable<typeof current> = { target, view: { status: "loading" } };
      current = entry;
      void Promise.resolve()
        .then(() => {
          if (current !== entry || !sameTarget(target, resolve())) return;
          return target.client.inspectHarness({ harnessId: harnessIdSchema.parse("codex") });
        })
        .then(
          (inspection) => {
            if (current !== entry || !sameTarget(target, resolve())) return;
            entry.view =
              inspection?.status === "ready" &&
              inspection.capabilities.configuration.selectPermissionMode &&
              inspection.permissionModes?.modes.length
                ? { status: "ready", catalog: inspection.permissionModes }
                : { status: "unsupported" };
            render();
          },
          () => {
            if (current !== entry || !sameTarget(target, resolve())) return;
            entry.view = { status: "unsupported" };
            render();
          },
        );
      return entry.view;
    },
    async select(permissionModeId: string): Promise<void> {
      const entry = current;
      if (!entry || !sameTarget(entry.target, resolve())) return;
      const { target, view } = entry;
      const { catalog } = view;
      if (!catalog || (view.status !== "ready" && view.status !== "error")) return;
      const mode = catalog.modes.find(({ id }) => id === permissionModeId);
      if (!mode) return;

      entry.view = { ...view, status: "selecting" };
      render();
      try {
        const applied = await target.client.selectThreadPermissionMode({
          threadId: target.threadId,
          permissionModeId: mode.id,
        });
        if (applied.effectivePermissionModeId !== permissionModeId) {
          throw new Error("Codex did not confirm the permission mode");
        }
        entry.view = { status: "ready", catalog, selected: mode.id };
      } catch (error) {
        entry.view = { ...view, status: "error", error: String(error), selectionRejected: true };
      }
      if (current === entry && sameTarget(target, resolve())) render();
    },
  };
}
