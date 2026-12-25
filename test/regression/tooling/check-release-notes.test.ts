import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM script without type declarations
import { checkReleaseNotes } from "../../../scripts/check-release-notes.mjs";

const VALID = "## 修复\n- 修复问题。\n\n## 贡献者\n感谢 @someone。\n";

describe("release notes template check", () => {
  it("accepts valid notes, including CRLF files", () => {
    expect(() => checkReleaseNotes(VALID, "v1.2.3")).not.toThrow();
    expect(() => checkReleaseNotes(VALID.replaceAll("\n", "\r\n"), "v1.2.3")).not.toThrow();
  });

  it.each([
    ["a version heading", "# v1.2.3\n\n## 修复\n- a\n\n## 贡献者\nb", /must start with/],
    ["only contributors", "## 贡献者\nb", /sections must be/],
    ["contributors not last", "## 贡献者\nb\n\n## 修复\n- a", /sections must be/],
    ["sections out of order", "## 修复\n- a\n\n## 升级\n- b\n\n## 贡献者\nc", /sections must be/],
    ["an unknown section", "## 下载\n- a\n\n## 贡献者\nb", /sections must be/],
    ["an empty section", "## 修复\n\n## 贡献者\nb", /section 修复 is empty/],
  ])("rejects %s", (_name, text, message) => {
    expect(() => checkReleaseNotes(text, "v1.2.3")).toThrow(message);
  });

  it("checks the matching file from the command line", () => {
    const root = mkdtempSync(join(tmpdir(), "release-notes-"));
    try {
      mkdirSync(join(root, "docs/releases"), { recursive: true });
      const run = () => execFileSync(process.execPath, [resolve("scripts/check-release-notes.mjs"), "v1.2.3"], { cwd: root, stdio: "pipe" });
      writeFileSync(join(root, "docs/releases/v1.2.3.md"), VALID);
      expect(run).not.toThrow();
      writeFileSync(join(root, "docs/releases/v1.2.3.md"), `# v1.2.3\n\n${VALID}`);
      expect(run).toThrow(/must start with/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
