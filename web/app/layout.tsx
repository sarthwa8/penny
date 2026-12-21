import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Silkscreen } from "next/font/google";
import { SiteFooter, SiteHeader } from "./components/Chrome";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });
const pixel = Silkscreen({ subsets: ["latin"], weight: "400", variable: "--font-pixel", display: "swap" });

const site =
  process.env.SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://penny-code.vercel.app");

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: "Penny — know what your next message will cost", template: "%s · Penny" },
  description:
    "What your next Claude Code message will cost, before you send it: in dollars or as a share of your Pro/Max limit. Learned from your own history.",
  openGraph: {
    type: "website",
    title: "Penny — know what your next message will cost",
    description: "What your next Claude Code message will cost, before you send it.",
    images: ["/og.png"],
  },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' shape-rendering='crispEdges'%3E%3Crect x='4' y='1' width='8' height='1' fill='%237a3d17'/%3E%3Crect x='3' y='2' width='2' height='1' fill='%237a3d17'/%3E%3Crect x='5' y='2' width='6' height='1' fill='%23e7a463'/%3E%3Crect x='11' y='2' width='2' height='1' fill='%237a3d17'/%3E%3Crect x='2' y='3' width='2' height='1' fill='%237a3d17'/%3E%3Crect x='4' y='3' width='1' height='1' fill='%23e7a463'/%3E%3Crect x='5' y='3' width='2' height='1' fill='%23ffd8a8'/%3E%3Crect x='7' y='3' width='5' height='1' fill='%23c4773a'/%3E%3Crect x='12' y='3' width='2' height='1' fill='%237a3d17'/%3E%3Crect x='1' y='4' width='2' height='1' fill='%237a3d17'/%3E%3Crect x='3' y='4' width='1' height='1' fill='%23e7a463'/%3E%3Crect x='4' y='4' width='2' height='1' fill='%23ffd8a8'/%3E%3Crect x='6' y='4' width='7' height='1' fill='%23c4773a'/%3E%3Crect x='13' y='4' width='2' height='1' fill='%237a3d17'/%3E%3Crect x='1' y='5' width='1' height='1' fill='%237a3d17'/%3E%3Crect x='2' y='5' width='1' height='1' fill='%23e7a463'/%3E%3Crect x='3' y='5' width='1' height='1' fill='%23ffd8a8'/%3E%3Crect x='4' y='5' width='1' height='1' fill='%23c4773a'/%3E%3Crect x='5' y='5' width='1' height='1' fill='%234a220a'/%3E%3Crect x='6' y='5' width='8' height='1' fill='%23c4773a'/%3E%3Crect x='14' y='5' width='1' height='1' fill='%237a3d17'/%3E%3Crect x='1' y='6' width='1' height='1' fill='%237a3d17'/%3E%3Crect x='2' y='6' width='1' height='1' fill='%23e7a463'/%3E%3Crect x='3' y='6' width='1' height='1' fill='%23ffd8a8'/%3E%3Crect x='4' y='6' width='2' height='1' fill='%23c4773a'/%3E%3Crect x='6' y='6' width='1' height='1' fill='%234a220a'/%3E%3Crect x='7' y='6' width='7' height='1' fill='%23c4773a'/%3E%3Crect x='14' y='6' width='1' height='1' fill='%237a3d17'/%3E%3Crect x='1' y='7' width='1' height='1' fill='%237a3d17'/%3E%3Crect x='2' y='7' width='1' height='1' fill='%23e7a463'/%3E%3Crect x='3' y='7' width='4' height='1' fill='%23c4773a'/%3E%3Crect x='7' y='7' width='1' height='1' fill='%234a220a'/%3E%3Crect x='8' y='7' width='6' height='1' fill='%23c4773a'/%3E%3Crect x='14' y='7' width='1' height='1' fill='%237a3d17'/%3E%3Crect x='1' y='8' width='1' height='1' fill='%237a3d17'/%3E%3Crect x='2' y='8' width='1' height='1' fill='%23e7a463'/%3E%3Crect x='3' y='8' width='3' height='1' fill='%23c4773a'/%3E%3Crect x='6' y='8' width='1' height='1' fill='%234a220a'/%3E%3Crect x='7' y='8' width='7' height='1' fill='%23c4773a'/%3E%3Crect x='14' y='8' width='1' height='1' fill='%237a3d17'/%3E%3Crect x='1' y='9' width='1' height='1' fill='%237a3d17'/%3E%3Crect x='2' y='9' width='1' height='1' fill='%23e7a463'/%3E%3Crect x='3' y='9' width='2' height='1' fill='%23c4773a'/%3E%3Crect x='5' y='9' width='1' height='1' fill='%234a220a'/%3E%3Crect x='6' y='9' width='8' height='1' fill='%23c4773a'/%3E%3Crect x='14' y='9' width='1' height='1' fill='%237a3d17'/%3E%3Crect x='1' y='10' width='1' height='1' fill='%237a3d17'/%3E%3Crect x='2' y='10' width='1' height='1' fill='%23e7a463'/%3E%3Crect x='3' y='10' width='5' height='1' fill='%23c4773a'/%3E%3Crect x='8' y='10' width='4' height='1' fill='%234a220a'/%3E%3Crect x='12' y='10' width='2' height='1' fill='%23c4773a'/%3E%3Crect x='14' y='10' width='1' height='1' fill='%237a3d17'/%3E%3Crect x='1' y='11' width='2' height='1' fill='%237a3d17'/%3E%3Crect x='3' y='11' width='10' height='1' fill='%23c4773a'/%3E%3Crect x='13' y='11' width='2' height='1' fill='%237a3d17'/%3E%3Crect x='2' y='12' width='2' height='1' fill='%237a3d17'/%3E%3Crect x='4' y='12' width='8' height='1' fill='%23c4773a'/%3E%3Crect x='12' y='12' width='2' height='1' fill='%237a3d17'/%3E%3Crect x='3' y='13' width='2' height='1' fill='%237a3d17'/%3E%3Crect x='5' y='13' width='6' height='1' fill='%23c4773a'/%3E%3Crect x='11' y='13' width='2' height='1' fill='%237a3d17'/%3E%3Crect x='4' y='14' width='8' height='1' fill='%237a3d17'/%3E%3C/svg%3E",
  },
};

export const viewport: Viewport = { themeColor: "#000000", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${pixel.variable}`}>
      <body>
        <SiteHeader />
        <main>{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
