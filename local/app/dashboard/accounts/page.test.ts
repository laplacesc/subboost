import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmDialog } from "@subboost/ui/components/ui/confirm-dialog";
import { toast } from "@subboost/ui/components/ui/toaster";
import type { AdminAccountView } from "@local/lib/account-admin";

const harness = vi.hoisted(() => ({
  buttons: [] as Array<Record<string, unknown>>,
  chips: [] as Array<Record<string, unknown>>,
  cleanups: [] as Array<() => void>,
  enabled: false,
  overrides: {} as Record<number, unknown>,
  setters: [] as Array<ReturnType<typeof vi.fn>>,
  stateIndex: 0,
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useEffect: (effect: React.EffectCallback, deps?: React.DependencyList) => {
      if (!harness.enabled) return actual.useEffect(effect, deps);
      const cleanup = effect();
      if (typeof cleanup === "function") harness.cleanups.push(cleanup);
    },
    useState: (initial: unknown) => {
      if (!harness.enabled) return actual.useState(initial);
      const index = harness.stateIndex++;
      const value = Object.prototype.hasOwnProperty.call(harness.overrides, index)
        ? harness.overrides[index]
        : initial;
      const setter = vi.fn();
      harness.setters[index] = setter;
      return [value, setter];
    },
  };
});

vi.mock("lucide-react", () => ({
  Lock: () => React.createElement("span", null, "lock"),
  Trash2: () => React.createElement("span", null, "trash"),
  UserRound: () => React.createElement("span", null, "user"),
  Users: () => React.createElement("span", null, "users"),
}));

vi.mock("@subboost/ui/components/ui/button", () => ({
  Button: (props: Record<string, unknown>) => {
    harness.buttons.push(props);
    return React.createElement("button", null, props.children as React.ReactNode);
  },
}));

vi.mock("@subboost/ui/components/ui/card", () => ({
  Card: (props: Record<string, unknown>) => React.createElement("section", null, props.children as React.ReactNode),
  CardContent: (props: Record<string, unknown>) => React.createElement("div", null, props.children as React.ReactNode),
  CardHeader: (props: Record<string, unknown>) => React.createElement("header", null, props.children as React.ReactNode),
  CardTitle: (props: Record<string, unknown>) => React.createElement("h2", null, props.children as React.ReactNode),
}));

vi.mock("@subboost/ui/components/ui/choice-group", () => ({
  ChoiceGroup: (props: Record<string, unknown>) => React.createElement("div", null, props.children as React.ReactNode),
  ChoiceChip: (props: Record<string, unknown>) => {
    harness.chips.push(props);
    return React.createElement("button", null, String(props.label ?? ""));
  },
}));

vi.mock("@subboost/ui/components/ui/confirm-dialog", () => ({ confirmDialog: vi.fn() }));
vi.mock("@subboost/ui/components/ui/toaster", () => ({ toast: vi.fn() }));

import AccountsPage from "./page";

const adminAccount: AdminAccountView = {
  id: "acc-admin",
  kind: "PASSWORD",
  level: 4,
  loginIdentifier: "admin",
  githubId: null,
  displayName: null,
  avatarUrl: null,
  subscriptionCount: 1,
  templateCount: 0,
  lastLoginAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

const githubAccount: AdminAccountView = {
  id: "acc-gh",
  kind: "GITHUB",
  level: 1,
  loginIdentifier: "octo",
  githubId: "1",
  displayName: "Octo Cat",
  avatarUrl: "https://avatars.githubusercontent.com/u/1",
  subscriptionCount: 2,
  templateCount: 1,
  lastLoginAt: "2026-06-01T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
};

function renderPage(overrides: Record<number, unknown> = {}) {
  harness.enabled = true;
  harness.overrides = overrides;
  harness.stateIndex = 0;
  harness.setters = [];
  harness.cleanups = [];
  harness.buttons = [];
  harness.chips = [];
  try {
    const html = renderToStaticMarkup(React.createElement(AccountsPage));
    return {
      html,
      setState: harness.setters[0],
      setPendingId: harness.setters[1],
      cleanups: harness.cleanups,
      buttons: harness.buttons,
      chips: harness.chips,
    };
  } finally {
    harness.enabled = false;
  }
}

async function flush() {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
}

describe("dashboard accounts page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("handles loading, 401/403 denied, fetch error, non-Error rejection, and unmount cancellation", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
    const unauth = renderPage();
    expect(unauth.html).toContain("正在加载账户");
    await flush();
    expect(unauth.setState).toHaveBeenCalledWith({ status: "denied", message: "请先登录管理员账户。" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 403 })));
    const forbidden = renderPage({ 0: { status: "denied", message: "只有管理员可以管理账户。" } });
    expect(forbidden.html).toContain("只有管理员可以管理账户。");
    await flush();
    expect(forbidden.setState).toHaveBeenCalledWith({ status: "denied", message: "只有管理员可以管理账户。" });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue("boom"));
    const nonError = renderPage({ 0: { status: "error", message: "加载账户失败" } });
    expect(nonError.html).toContain("加载账户失败");
    await flush();
    expect(nonError.setState).toHaveBeenCalledWith({ status: "error", message: "加载账户失败" });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
    const errView = renderPage();
    await flush();
    expect(errView.setState).toHaveBeenCalledWith({ status: "error", message: "network down" });

    const { promise, resolve } = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", vi.fn(() => promise));
    const cancelled = renderPage();
    cancelled.cleanups[0]();
    resolve(new Response(null, { status: 401 }));
    await flush();
    expect(cancelled.setState).not.toHaveBeenCalled();

    const { promise: errPromise, reject: rejectErr } = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", vi.fn(() => errPromise));
    const cancelledErr = renderPage();
    cancelledErr.cleanups[0]();
    rejectErr(new Error("ignored"));
    await flush();
    expect(cancelledErr.setState).not.toHaveBeenCalled();
  });

  it("loads accounts, updates GitHub level, and deletes accounts with success and error paths", async () => {
    const readyState = {
      status: "ready" as const,
      currentAccountId: adminAccount.id,
      accounts: [adminAccount, githubAccount],
    };

    const loadFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ currentAccountId: adminAccount.id, accounts: [adminAccount, githubAccount] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", loadFetch);
    const loaded = renderPage({ 0: readyState });
    expect(loaded.html).toContain("（当前账户）");
    expect(loaded.html).toContain("从未登录");
    expect(loaded.html).toContain("Octo Cat");
    await flush();
    expect(loaded.setState).toHaveBeenCalledWith(readyState);

    // Clicking the already-selected level is a no-op
    (loaded.chips[0].onClick as () => void)();
    expect(loaded.setPendingId).not.toHaveBeenCalled();

    // Level change success
    const updated = { ...githubAccount, level: 2 as const };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ account: updated }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ));
    (loaded.chips[1].onClick as () => void)();
    await flush();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "success" }));
    const levelUpdater = loaded.setState.mock.calls.at(-1)?.[0] as (s: typeof readyState | { status: "loading" }) => unknown;
    expect(levelUpdater(readyState)).toEqual({ ...readyState, accounts: [adminAccount, updated] });
    expect(levelUpdater({ status: "loading" })).toEqual({ status: "loading" });

    // Level change failure (Error & non-Error)
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("bad level")));
    (loaded.chips[2].onClick as () => void)();
    await flush();
    expect(toast).toHaveBeenCalledWith({ title: "bad level", variant: "destructive" });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue("unknown"));
    (loaded.chips[2].onClick as () => void)();
    await flush();
    expect(toast).toHaveBeenCalledWith({ title: "调整等级失败", variant: "destructive" });

    // Delete cancelled
    vi.mocked(confirmDialog).mockResolvedValueOnce(false);
    const deleteClick = loaded.buttons[0].onClick as () => void;
    deleteClick();
    await flush();

    // Delete success
    vi.mocked(confirmDialog).mockResolvedValueOnce(true);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ));
    deleteClick();
    await flush();
    const deleteUpdater = loaded.setState.mock.calls.at(-1)?.[0] as (s: typeof readyState | { status: "loading" }) => unknown;
    expect(deleteUpdater(readyState)).toEqual({ ...readyState, accounts: [adminAccount] });
    expect(deleteUpdater({ status: "loading" })).toEqual({ status: "loading" });

    // Delete failure (Error & non-Error)
    vi.mocked(confirmDialog).mockResolvedValueOnce(true);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("delete err")));
    deleteClick();
    await flush();
    expect(toast).toHaveBeenCalledWith({ title: "delete err", variant: "destructive" });

    vi.mocked(confirmDialog).mockResolvedValueOnce(true);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue("oops"));
    deleteClick();
    await flush();
    expect(toast).toHaveBeenCalledWith({ title: "删除账户失败", variant: "destructive" });
  });
});
