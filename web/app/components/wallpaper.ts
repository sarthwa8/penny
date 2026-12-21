// The homepage background: dimmed pixel pennies and bits of code in offset
// rows, one small tile repeated. Built once at render time as an SVG.
import { COIN, COIN_PALETTE } from "./Pixel";

const GLYPHS = ["{ }", "=>", "$_", "//", "&&", "</>", "git", "fn", "!=", "++", "¢", "npm"];
const W = 240; // tile width: 4 columns of 60px
const H = 208; // 4 rows of 52px

export function wallpaper(): string {
  const coin = COIN.flatMap((r, y) => [...r].map((c, x) => (c === "." ? "" : `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${COIN_PALETTE[c]}"/>`))).join("");
  let body = "";
  let k = 0;
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 4; col++) {
      const x = col * 60 + (row % 2 ? 60 : 30);
      const y = row * 52 + 26;
      const coinHere = (row + col) % 2 === 0;
      const glyph = coinHere ? "" : GLYPHS[k++ % GLYPHS.length];
      // a tile that crosses the right edge is drawn again on the left
      for (const cx of x > W - 26 ? [x, x - W] : [x]) {
        if (coinHere) body += `<use href="#c" transform="translate(${cx - 15} ${y - 15}) scale(1.875)"/>`;
        else body += `<text x="${cx}" y="${y + 4}">${glyph.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</text>`;
      }
    }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><g id="c" opacity=".16">${coin}</g></defs><g font-family="ui-monospace,Menlo,monospace" font-size="12" font-weight="600" text-anchor="middle" fill="#1e1e21">${body}</g></svg>`;
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}
