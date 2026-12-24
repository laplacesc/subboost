import { afterEach, describe, expect, it, vi } from "vitest";
import { getSubscriptionUserInfoDisplay } from "../../../packages/ui/src/product/subscription/subscription-userinfo-display";
import { getGeneratedConfigPreview } from "../../../packages/ui/src/store/config-store/generated-policy-targets";
import { useUserStore } from "../../../packages/ui/src/store/user-store";

const GB = 1024 ** 3;

afterEach(() => {
  vi.unstubAllGlobals();
  useUserStore.getState().clearUser();
});

describe("subscription traffic display", () => {
  it.each([
    [{ total: 5 * GB }, "0 B/5.00 GB"],
    [{ upload: GB, download: GB, total: 50 * GB }, "2.00 GB/50.0 GB"],
    [{ total: 500 * GB }, "0 B/500 GB"],
    [{ download: 2048 }, "2.00 KB"],
    [{}, null],
  ])("formats %j", (info, traffic) => {
    expect(getSubscriptionUserInfoDisplay(info)).toEqual({ traffic, expire: null });
  });
});

describe("generated config preview", () => {
  it.each([
    ["no content", undefined],
    ["blank content", "  \n"],
    ["a null document", "null"],
    ["invalid YAML", "proxies: ["],
    ["missing groups", "proxies: []"],
    ["non-list groups", "proxy-groups: x\nproxies: []"],
    ["non-list proxies", "proxy-groups: []\nproxies: x"],
  ])("returns nothing for %s", (_name, yaml) => {
    expect(getGeneratedConfigPreview(yaml)).toBeUndefined();
  });

  it("treats empty lists as empty and skips unnamed entries", () => {
    expect(getGeneratedConfigPreview("proxy-groups:\nproxies:\n")).toMatchObject({ nodes: [], proxyGroups: [] });
    expect(getGeneratedConfigPreview("proxy-groups: [null, x, {name: 1}, {name: G}]\nproxies: [{type: ss}, {name: N}]"))
      .toMatchObject({ nodes: [{ name: "N" }], proxyGroups: [{ name: "G" }] });
  });
});

describe("user store failures", () => {
  it("treats a response without a user as signed out", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    await useUserStore.getState().fetchUser();
    expect(useUserStore.getState()).toMatchObject({ user: null, error: null, isLoading: false });
  });

  it("reports a fallback message when a request rejects with a non-Error", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject("offline")));
    await useUserStore.getState().fetchUser();
    expect(useUserStore.getState()).toMatchObject({ user: null, error: "获取用户信息失败", isLoading: false });
    await expect(useUserStore.getState().logout()).rejects.toThrow("退出登录失败");
    expect(useUserStore.getState().error).toBe("退出登录失败");
  });

  it("ignores assistant preference changes while signed out", () => {
    const before = useUserStore.getState();
    before.updateAiAssistantEnabled(true);
    expect(useUserStore.getState()).toBe(before);
  });
});
