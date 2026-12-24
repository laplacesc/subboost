import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmDialog } from "@subboost/ui/components/ui/confirm-dialog";
import type { WebUpdateStatus } from "@local/lib/web-update";
import { LocalUpdateCard } from "./local-update-card";

const mocks = vi.hoisted(() => ({
  useState: vi.fn(),
  useEffect: vi.fn(),
  cleanups: [] as Array<() => void>,
  button: vi.fn((props: React.ComponentProps<"button">) => React.createElement("button", props)),
}));

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useState: mocks.useState,
  useEffect: (effect: React.EffectCallback) => {
    mocks.useEffect(effect);
    const cleanup = effect();
    if (typeof cleanup === "function") mocks.cleanups.push(cleanup);
  },
}));
vi.mock("@subboost/ui/components/ui/button", () => ({ Button: mocks.button }));
vi.mock("@subboost/ui/components/ui/confirm-dialog", () => ({ confirmDialog: vi.fn() }));

const available = {
  currentVersion: "1.0.0", latestVersion: "1.1.0", hasUpdate: true,
  releaseUrl: "https://github.com/SubBoost/subboost/releases/tag/v1.1.0",
};

function renderCard(
  status: WebUpdateStatus | null,
  release: typeof available | null,
  loadingError = "",
  submitting = false,
) {
  const setStatus = vi.fn();
  const setRelease = vi.fn();
  const setError = vi.fn();
  const setSubmitting = vi.fn();
  mocks.useState
    .mockReturnValueOnce([status, setStatus])
    .mockReturnValueOnce([release, setRelease])
    .mockReturnValueOnce([loadingError, setError])
    .mockReturnValueOnce([submitting, setSubmitting]);
  const html = renderToStaticMarkup(React.createElement(LocalUpdateCard));
  return { html, setStatus, setRelease, setError, setSubmitting };
}

describe("local update card", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.cleanups = [];
    vi.stubGlobal("window", {
      setInterval: vi.fn(() => 42),
      clearInterval: vi.fn(),
    });
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the loading state, then the manual command when web updates are disabled", () => {
    expect(renderCard(null, null).html).toContain("正在检查更新");
    const { html } = renderCard("disabled", available);
    expect(html).toContain("subboost update");
    expect(html).toContain(available.releaseUrl);
    expect(mocks.button).not.toHaveBeenCalled();
  });

  it("hides the action when already up to date and disables it while an update is running", () => {
    expect(renderCard("idle", { ...available, hasUpdate: false }).html).toContain("1.0.0");
    expect(mocks.button).not.toHaveBeenCalled();
    expect(renderCard("running", available).html).toContain("正在备份和更新");
    expect(mocks.button.mock.lastCall?.[0].disabled).toBe(true);
  });

  it("loads status and release info on mount, polls when busy, and surfaces errors", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: "idle" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(available), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { setStatus, setRelease, setError } = renderCard("idle", null);
    await vi.waitFor(() => expect(setRelease).toHaveBeenCalledWith(available));
    expect(setStatus).toHaveBeenCalledWith("idle");
    expect(setError).toHaveBeenCalledWith("");
    mocks.cleanups.pop()?.();

    const busyFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "queued" }), { status: 200 }));
    vi.stubGlobal("fetch", busyFetch);
    renderCard("queued", available, "无法加载更新状态，请刷新重试。");
    await vi.waitFor(() => expect(busyFetch).toHaveBeenCalledTimes(1));
    expect(window.setInterval).toHaveBeenCalledTimes(1);
    const intervalCb = vi.mocked(window.setInterval).mock.calls[0][0] as () => void;
    intervalCb();
    await vi.waitFor(() => expect(busyFetch).toHaveBeenCalledTimes(2));
    mocks.cleanups.pop()?.();
    expect(window.clearInterval).toHaveBeenCalledWith(42);

    const failFetch = vi.fn().mockResolvedValue(new Response(null, { status: 500 }));
    vi.stubGlobal("fetch", failFetch);
    const failed = renderCard("idle", available);
    await vi.waitFor(() => expect(failed.setError).toHaveBeenCalledWith("无法加载更新状态，请刷新重试。"));
    mocks.cleanups.pop()?.();
  });

  it("does nothing when administrator cancels update confirmation", async () => {
    vi.mocked(confirmDialog).mockResolvedValue(false);
    const post = vi.fn();
    vi.stubGlobal("fetch", post);
    renderCard("idle", available);
    const button = mocks.button.mock.lastCall![0];
    button.onClick!({} as React.MouseEvent<HTMLButtonElement>);
    await Promise.resolve();
    expect(post).not.toHaveBeenCalledWith("/api/settings/web-update", { method: "POST" });
  });

  it.each([202, 409, 503])("handles HTTP %i after the administrator confirms", async (code) => {
    vi.mocked(confirmDialog).mockResolvedValue(true);
    const post = vi.fn().mockResolvedValue(new Response(null, { status: code }));
    vi.stubGlobal("fetch", post);
    const { setStatus, setError } = renderCard("idle", available);
    const button = mocks.button.mock.lastCall![0];
    expect(button.disabled).toBe(false);
    button.onClick!({} as React.MouseEvent<HTMLButtonElement>);
    await vi.waitFor(() => {
      if (code === 503) expect(setError).toHaveBeenCalledWith("无法确认更新请求，请刷新查看状态。");
      else expect(setStatus).toHaveBeenCalledWith("queued");
    });
    expect(post).toHaveBeenCalledWith("/api/settings/web-update", { method: "POST" });
  });
});
