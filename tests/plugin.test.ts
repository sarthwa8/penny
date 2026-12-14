import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Anthropic's plugin directory checks: an exact npx version, a README of
// 40+ words in the plugin folder, and a license. Keep them true on release.
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const pkg = JSON.parse(read("package.json")) as { version: string };

describe("Claude Code plugin", () => {
  it("pins npx to the package's exact version", () => {
    const sh = read("plugin/scripts/penny.sh");
    expect(sh).toContain(`PENNY_NPM="penny-code@${pkg.version}"`);
    expect(sh).not.toMatch(/penny-code@(latest|\^|~|0[ "])/);
  });

  it("has the same version in plugin.json and the marketplace", () => {
    const plugin = JSON.parse(read("plugin/.claude-plugin/plugin.json"));
    const market = JSON.parse(read(".claude-plugin/marketplace.json"));
    expect(plugin.version).toBe(pkg.version);
    expect(JSON.stringify(market)).toContain(`"${pkg.version}"`);
    expect(plugin.license).toBeTruthy();
  });

  it("has a README of at least 40 words outside code blocks", () => {
    const prose = read("plugin/README.md").replace(/```[\s\S]*?```/g, "");
    expect(prose.split(/\s+/).filter(Boolean).length).toBeGreaterThanOrEqual(40);
  });

  it("ships no system files", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => {
        const p = join(dir, f);
        return statSync(p).isDirectory() ? walk(p) : [f];
      });
    const bad = walk(join(root, "plugin")).filter((f) => /^(\.DS_Store|Thumbs\.db|desktop\.ini)$/.test(f));
    expect(bad).toEqual([]);
  });
});
