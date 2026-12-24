import { describe, expect, it } from "vitest";
import { buildMihomoEchOptsFromShareValue } from "../../../packages/core/src/mihomo/ech";
import { normalizeProtocolFields, normalizeWireGuardReserved } from "../../../packages/core/src/mihomo/protocol-fields";
import { isMihomoSupportedProxyNode } from "../../../packages/core/src/mihomo/proxy-sanitizer";
import { parseVMess } from "../../../packages/core/src/parser/protocols/vmess";
import { parseCustomRuleBatchImport } from "../../../packages/core/src/rules/custom-rule-batch-import";
import {
  isPlausibleSubscriptionUserInfo,
  mergeSubscriptionUserInfo,
} from "../../../packages/core/src/subscription/subscription-userinfo";

const UUID = "11111111-1111-4111-8111-111111111111";
const WG_KEY = `${"A".repeat(43)}=`;
const b64 = (value: string) => Buffer.from(value).toString("base64");

describe("VMess link boundaries", () => {
  it("accepts the standard form that the malformed ports are derived from", () => {
    expect(parseVMess(`vmess://ws+tls:${UUID}-0@vmess.example.com:443/?path=/a#Std`)).toMatchObject({
      name: "Std", server: "vmess.example.com", port: 443, uuid: UUID, alterId: 0, network: "ws", tls: true,
    });
  });

  it.each(["443x", "443:x"])("rejects a standard link with the port %s", (port) => {
    expect(() => parseVMess(`vmess://ws:${UUID}-0@h.example:${port}`)).toThrow("无效的标准 VMess 链接");
  });

  it.each(["vmess1://@h.example:443", `vmess1://${UUID}@:443`, `vmess1://${UUID}`])("rejects the Kitsunebi link %s", (uri) => {
    expect(() => parseVMess(uri)).toThrow();
  });

  it("rejects Shadowrocket links whose payload is not cipher:uuid@host:port", () => {
    expect(() => parseVMess(`vmess://${b64(`auto:${UUID}@h.example`)}?remarks=x`)).toThrow();
  });

  it.each([
    ["obfs=ws", "ws", false],
    ["obfs=wss", "ws", true],
    ["obfs=http", "http", false],
    ["aid=2", "tcp", false],
  ])("maps Quantumult %s", (option, network, tls) => {
    const node = parseVMess(`vmess://${b64(`Q = vmess, q.example.com, 443, aes-128-gcm, "${UUID}", ${option}`)}`);
    expect(node).toMatchObject({ name: "Q", server: "q.example.com", port: 443, cipher: "aes-128-gcm", uuid: UUID, network });
    expect(Boolean(node.tls)).toBe(tls);
  });

  it("rejects truncated Quantumult entries and unsupported transports", () => {
    expect(() => parseVMess(`vmess://${b64("Q = vmess, q.example.com, 443")}`)).toThrow("无效的 Quantumult VMess 配置");
    expect(() => parseVMess(`vmess://${b64(JSON.stringify({ add: "h.example", port: 443, id: UUID, net: "quic" }))}`)).toThrow("net=quic");
  });
});

describe("ECH share values", () => {
  it.each(["https://dns.example/dns-query", "HTTPS://dns.example", "h2+x-1.z://dns.example?x=1"])("keeps the query name for resolver %s", (resolver) => {
    expect(buildMihomoEchOptsFromShareValue(`ech.example.com+${resolver}`)).toEqual({ enable: true, "query-server-name": "ech.example.com" });
  });

  it.each([
    "dns.example", "://dns.example", "1https://dns.example", "[https://dns.example", "{https://dns.example",
    "ht_tps://dns.example", "ht{tps://dns.example", "ht@tps://dns.example", "ht tps://dns.example", "ht:tps://dns.example",
    "https://", "https:///path", "https://dns .example", "https://dns\u007f.example", "https://[bad",
  ])("drops the query name for invalid resolver %j", (resolver) => {
    expect(buildMihomoEchOptsFromShareValue(`ech.example.com+${resolver}`)).toEqual({ enable: true });
  });
});

describe("WireGuard field normalization", () => {
  it.each([
    ["AQID", [1, 2, 3]],
    ["1, 2,3", [1, 2, 3]],
    [[1, "2", 3], [1, 2, 3]],
    [[1, "x", 3], undefined],
    [[1, null, 3], undefined],
    [[1.5, 2, 3], undefined],
    ["1,2,256", undefined],
    [[-1, 2, 3], undefined],
    ["1,2", undefined],
    [42, undefined],
  ])("normalizes reserved %j", (value, expected) => {
    expect(normalizeWireGuardReserved(value)).toEqual(expected);
  });

  it("normalizes keepalive aliases and rejects invalid values", () => {
    expect(normalizeProtocolFields({ type: "wireguard", keepalive: " 25 " })).toEqual({ type: "wireguard", "persistent-keepalive": 25 });
    expect(normalizeProtocolFields({ type: "wireguard", persistentKeepalive: 0 })).toEqual({ type: "wireguard", "persistent-keepalive": 0 });
    for (const keepalive of ["soon", true, 1.5, -1, 65536]) {
      expect(() => normalizeProtocolFields({ type: "wireguard", keepalive })).toThrow("persistent-keepalive 无效");
    }
  });

  it("normalizes reserved per peer and leaves malformed peers for validation", () => {
    expect(normalizeProtocolFields({ type: "wireguard", reserved: "bad", peers: [null, "peer", [], {}, { reserved: "1,2,3" }, { reserved: "bad" }] }))
      .toEqual({ type: "wireguard", peers: [null, "peer", [], {}, { reserved: [1, 2, 3] }, {}] });
  });
});

describe("proxy node support checks", () => {
  const wireguard = { name: "wg", type: "wireguard", server: "wg.example.com", port: 51820, ip: "10.0.0.2", "private-key": WG_KEY, "public-key": WG_KEY };
  const ssh = { name: "ssh", type: "ssh", server: "ssh.example.com", port: 22, username: "root", password: "secret" };

  it("validates WireGuard peer keys", () => {
    const peer = { server: "wg.example.com", port: 51820, "public-key": WG_KEY };
    expect(isMihomoSupportedProxyNode(wireguard)).toBe(true);
    expect(isMihomoSupportedProxyNode({ ...wireguard, "private-key": "bad" })).toBe(false);
    expect(isMihomoSupportedProxyNode({ ...wireguard, peers: [peer, { ...peer, "pre-shared-key": WG_KEY }] })).toBe(true);
    for (const bad of [null, { ...peer, "public-key": "bad" }, { ...peer, "pre-shared-key": "bad" }]) {
      expect(isMihomoSupportedProxyNode({ ...wireguard, peers: [bad] })).toBe(false);
    }
  });

  it.each([
    ["ssh-ed25519 AAAA+/09== comment", true],
    ["ssh-ecdsa-Custom-1 AAAA", true],
    ["ssh-ecdsa- AAAA", false],
    ["ssh-ecdsa-a_b AAAA", false],
    ["ssh-unknown AAAA", false],
    ["ssh-ed25519", false],
    ["ssh-ed25519 AA$A", false],
  ])("checks the SSH host key %s", (key, supported) => {
    expect(isMihomoSupportedProxyNode({ ...ssh, "host-key": [key] })).toBe(supported);
  });
});

describe("batch rule import and traffic info", () => {
  it("keeps commas inside regex quantifiers and scoped options", () => {
    const parse = (text: string) => parseCustomRuleBatchImport({
      text, defaultType: "DOMAIN", defaultTarget: "Proxy", defaultNoResolve: false, targetOptions: ["Proxy", "DIRECT"], existingRules: [],
    });
    for (const pattern of ["^a{2,3}$", "^a{2}b{2x}$", "^(?i:a{1,}b)$", "^(?x-i)a{1,2}$"]) {
      expect(parse(`DOMAIN-REGEX,${pattern},DIRECT`).rules, pattern).toMatchObject([{ type: "DOMAIN-REGEX", value: pattern, target: "DIRECT" }]);
    }
    expect(parse("-\n- ,DIRECT").rules).toEqual([]);
  });

  it("treats traffic up to 1 KiB as a placeholder and ignores invalid patches", () => {
    expect(isPlausibleSubscriptionUserInfo({ total: 1000, upload: 1, download: 1 })).toBe(false);
    expect(isPlausibleSubscriptionUserInfo({ total: 1000, upload: 2000, download: 0 })).toBe(true);
    expect(mergeSubscriptionUserInfo({ total: 5000, download: 10 }, { upload: 20, download: Number.NaN })).toMatchObject({ total: 5000, upload: 20, download: 10 });
  });
});
