import type { NextConfig } from "next";

// Vercel runs the app with a server, so the feedback form can post to
// /api/feedback. The GitHub Pages workflow (PAGES_BASE_PATH set) still exports
// plain files under /penny; there the route is left out and the form links to
// GitHub instead. Route files that need a server are named *.server.ts so the
// static export never sees them.
const basePath = process.env.PAGES_BASE_PATH || undefined;
const staticExport = Boolean(basePath);

const config: NextConfig = {
  output: staticExport ? "export" : undefined,
  pageExtensions: staticExport ? ["tsx", "ts"] : ["tsx", "ts", "server.ts"],
  trailingSlash: true,
  basePath,
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath ?? "",
    NEXT_PUBLIC_FEEDBACK_API: staticExport ? "" : "/api/feedback/",
  },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default config;
