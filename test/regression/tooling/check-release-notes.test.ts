import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script without type declarations
import { releaseTitle } from "../../../scripts/check-release-notes.mjs";

const notes = (sections: string, heading = "# v1.2.3 — 2026-12-24") => `${heading}\n\n${sections}`;
const VALID = notes("## 修复\n- 修复问题。\n\n## 贡献者\n感谢 @someone。\n");

describe("release notes template check", () => {
  it("returns the title for valid notes, including CRLF files", () => {
    expect(releaseTitle(VALID, "v1.2.3")).toBe("v1.2.3 — 2026-12-24");
    expect(releaseTitle(VALID.replaceAll("\n", "\r\n"), "v1.2.3")).toBe("v1.2.3 — 2026-12-24");
  });

  it.each([
    ["another tag", notes("## 修复\n- a\n\n## 贡献者\nb", "# v1.2.4 — 2026-12-24"), /must start with/],
    ["a missing heading marker", notes("## 修复\n- a\n\n## 贡献者\nb", "v1.2.3 — 2026-12-24"), /must start with/],
    ["a malformed date", notes("## 修复\n- a\n\n## 贡献者\nb", "# v1.2.3 — 2026-12"), /must start with/],
    ["only contributors", notes("## 贡献者\nb"), /sections must be/],
    ["contributors not last", notes("## 贡献者\nb\n\n## 修复\n- a"), /sections must be/],
    ["sections out of order", notes("## 修复\n- a\n\n## 升级\n- b\n\n## 贡献者\nc"), /sections must be/],
    ["an unknown section", notes("## 下载\n- a\n\n## 贡献者\nb"), /sections must be/],
    ["an empty section", notes("## 修复\n\n## 贡献者\nb"), /section 修复 is empty/],
  ])("rejects %s", (_name, text, message) => {
    expect(() => releaseTitle(text, "v1.2.3")).toThrow(message);
  });

  it("prints the title from the command line", () => {
    const root = mkdtempSync(join(tmpdir(), "release-notes-"));
    try {
      mkdirSync(join(root, "docs/releases"), { recursive: true });
      writeFileSync(join(root, "docs/releases/v1.2.3.md"), VALID);
      const output = execFileSync(process.execPath, [resolve("scripts/check-release-notes.mjs"), "v1.2.3"], { cwd: root, encoding: "utf8" });
      expect(output).toBe("v1.2.3 — 2026-12-24\n");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
