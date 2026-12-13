import Link from "next/link";
import { PixelCoin } from "./Pixel";

export const GITHUB = "https://github.com/sarthwa8/penny";


export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="page">
        <Link href="/" className="wordmark" aria-label="Penny home">
          <PixelCoin size={26} />
          <span>Penny</span>
        </Link>
        <nav className="nav" aria-label="Main">
          <Link href="/docs">Docs</Link>
          <Link href="/explorer">
            Analyze<span className="long"> spend</span>
          </Link>
          <Link href="/feedback">Feedback</Link>
          <a className="gh" href={GITHUB}>
            GitHub
          </a>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="page">
        <p>Penny is free and open source (MIT).</p>
        <nav aria-label="Footer">
          <Link href="/docs">Docs</Link>
          <Link href="/explorer">Analyze spend</Link>
          <Link href="/feedback">Send feedback</Link>
          <a href={`${GITHUB}/blob/main/CHANGELOG.md`}>Changelog</a>
          <a href={GITHUB}>GitHub</a>
        </nav>
      </div>
    </footer>
  );
}
