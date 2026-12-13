// `penny feedback`: open the website's feedback form, with the version filled
// in. Always prints the link too, for terminals with no browser.

import { spawn } from "node:child_process";
import { PENNY_VERSION } from "./version.js";

export const FEEDBACK_URL = "https://penny-code.vercel.app/feedback/";

export function feedbackUrl(version = PENNY_VERSION): string {
  return `${FEEDBACK_URL}?v=${encodeURIComponent(version)}&from=cli`;
}

function openerFor(platform: NodeJS.Platform): [string, string[]] | undefined {
  if (platform === "darwin") return ["open", []];
  if (platform === "win32") return ["cmd", ["/c", "start", '""']];
  if (platform === "linux" || platform === "freebsd" || platform === "openbsd") return ["xdg-open", []];
  return undefined;
}

export function runFeedback(opts: { print?: boolean } = {}): number {
  const url = feedbackUrl();
  console.log(`Tell us what broke, what's confusing, or what Penny should do next. No account needed:\n\n  ${url}\n`);
  const opener = opts.print ? undefined : openerFor(process.platform);
  if (opener) {
    try {
      const child = spawn(opener[0], [...opener[1], url], { stdio: "ignore", detached: true });
      child.on("error", () => {}); // no browser: the printed link is enough
      child.unref();
    } catch {
      // same
    }
  }
  return 0;
}
