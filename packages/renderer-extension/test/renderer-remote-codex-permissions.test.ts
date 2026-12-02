// @vitest-environment jsdom

import { harnessInspectionSchema, hostThreadIdSchema } from "@codexhost/shared-contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  disposeComposerAgentControl,
  mountComposerAgentControl,
  renderComposerAgentControl,
} from "../src/renderer-composer-dom.js";
import { createRemoteCodexPermissions } from "../src/renderer-remote-codex-permissions.js";

const workspace = ":workspace";
const inspect = harnessInspectionSchema.parse({
  status: "ready",
  catalog: { models: [], thinkingOptions: [] },
  permissionModes: {
    modes: [{ id: workspace, label: "Workspace write" }],
    defaultModeId: workspace,
  },
  capabilities: {
    configuration: { selectModel: true, selectThinkingOption: true, selectPermissionMode: true },
    history: { fork: true, forkAcrossCwd: false, rollbackLastTurn: false },
  },
});

function setup() {
  const client = {
    inspectHarness: vi.fn().mockResolvedValue(inspect),
    selectThreadPermissionMode: vi.fn().mockResolvedValue({ effectivePermissionModeId: workspace }),
  };
  const target = { hostId: "remote", threadId: hostThreadIdSchema.parse("thread-1"), client };
  const resolve = vi.fn<() => typeof target | null>(() => target);
  const control = createRemoteCodexPermissions(resolve, vi.fn());
  return { client, target, resolve, control };
}

describe("remote native Codex permission fallback", () => {
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, "animate");
    vi.unstubAllGlobals();
  });

  it("places the fallback in the footer and removes it when the native button returns", async () => {
    Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: vi.fn() });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const { control } = setup();
    const composer = document.createElement("div");
    composer.setAttribute("data-codex-composer-root", "");
    const toolbar = composer.appendChild(document.createElement("div"));
    const send = toolbar.appendChild(document.createElement("button"));
    document.body.append(composer);
    const noop = () => undefined;
    const dom = mountComposerAgentControl(
      composer,
      "test",
      send,
      ["codex"],
      noop,
      noop,
      noop,
      noop,
      noop,
      noop,
      noop,
    );
    const render = () =>
      renderComposerAgentControl(
        dom,
        { agent: "codex", phase: "locked" },
        "ready",
        false,
        {},
        undefined,
        undefined,
        null,
        null,
        "en",
        null,
        false,
        null,
        false,
        control.view(),
      );
    try {
      render();
      await expect.poll(() => control.view()?.status).toBe("ready");
      render();
      expect(dom.permissionModePicker.root.parentElement).toBe(toolbar);
      expect(dom.permissionModePicker.root.style.display).toBe("inline-flex");
      expect(dom.permissionModePicker.options.get(workspace)?.button.disabled).toBe(false);
      const native = toolbar.appendChild(document.createElement("button"));
      native.setAttribute("aria-haspopup", "menu");
      native.setAttribute("data-composer-navigation-target", "permissions");
      render();
      expect(dom.permissionModePicker.root.style.display).toBe("none");
      expect(native.hidden).toBe(false);
    } finally {
      disposeComposerAgentControl(dom);
      composer.remove();
    }
  });

  it("uses the remote catalog and only marks a confirmed selection", async () => {
    const { client, target, control } = setup();
    expect(control.view()).toEqual({ status: "loading" });
    await expect.poll(() => control.view()?.status).toBe("ready");
    expect(client.inspectHarness).toHaveBeenCalledExactlyOnceWith({ harnessId: "codex" });
    expect(control.view()?.selected).toBeUndefined();
    await control.select(":danger-full-access");
    expect(client.selectThreadPermissionMode).not.toHaveBeenCalled();
    client.selectThreadPermissionMode.mockResolvedValueOnce({});
    await control.select(workspace);
    expect(control.view()).toMatchObject({ status: "error", selectionRejected: true });
    expect(control.view()?.selected).toBeUndefined();
    await control.select(workspace);
    expect(client.selectThreadPermissionMode).toHaveBeenLastCalledWith({
      threadId: target.threadId,
      permissionModeId: workspace,
    });
    expect(control.view()).toMatchObject({ status: "ready", selected: workspace });
  });

  it("does not apply a stale click after navigation or when the native button returns", async () => {
    const { client, target, resolve, control } = setup();
    control.view();
    await expect.poll(() => control.view()?.status).toBe("ready");
    resolve.mockReturnValue({ ...target, hostId: "another-remote" });
    await control.select(workspace);
    expect(client.selectThreadPermissionMode).not.toHaveBeenCalled();
    resolve.mockReturnValue(null);
    expect(control.view()).toBeUndefined();
    await control.select(workspace);
    expect(client.selectThreadPermissionMode).not.toHaveBeenCalled();
  });
});
