"use client";

// A 3D penny drawn in ASCII, filling its positioned parent. Moving the cursor
// across the window flips it: centre shows the face (stamped ">_"), the edges
// show the back (stamped "¢"), and vertical movement tilts it a little.
// Touch devices get a slow idle spin; reduced motion gets one still frame.
//
// Rendering works like the classic donut.c: sample points on the coin's two
// faces and rim, rotate them, project with a z-buffer, and pick a character
// by how much each surface faces the light. Engraved details are just points
// with their brightness pushed down.

import { useEffect, useRef } from "react";

const RAMP = " .,:;-=+*#%@";
const THICK = 0.14;

// 7x7 stamps, sampled across the middle of each face. "#" = engraved.
const FRONT = ["#......", ".#.....", "..#....", ".#.....", "#......", "...####", "......."];
const BACK = ["...#...", ".#####.", "#..#...", "#..#...", "#..#...", ".#####.", "...#..."];

function stamp(bitmap: string[], u: number, v: number): boolean {
  // u, v in coin units; the stamp spans [-0.42, 0.42].
  const s = 0.42;
  if (u < -s || u > s || v < -s || v > s) return false;
  const col = Math.min(6, Math.floor(((u + s) / (2 * s)) * 7));
  const row = Math.min(6, Math.floor(((s - v) / (2 * s)) * 7));
  return bitmap[row][col] === "#";
}

export function AsciiCoin() {
  const pre = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const el = pre.current;
    const host = el?.parentElement;
    if (!el || !host) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hover = window.matchMedia("(hover: hover)").matches;

    let cols = 0;
    let rows = 0;
    let z = new Float32Array(0);
    let out: string[] = [];
    let charW = 6;
    let charH = 10;

    const measure = () => {
      const probe = document.createElement("span");
      probe.textContent = "0".repeat(20);
      el.appendChild(probe);
      const r = probe.getBoundingClientRect();
      el.removeChild(probe);
      charW = r.width / 20 || 6;
      charH = parseFloat(getComputedStyle(el).lineHeight) || r.height || 10;
      cols = Math.max(10, Math.floor(host.clientWidth / charW));
      rows = Math.max(6, Math.floor(host.clientHeight / charH));
      z = new Float32Array(cols * rows);
      out = new Array(cols * rows);
    };

    // Precomputed sample angles.
    const NA = 720;
    const cosA = new Float32Array(NA);
    const sinA = new Float32Array(NA);
    for (let i = 0; i < NA; i++) {
      cosA[i] = Math.cos((i / NA) * Math.PI * 2);
      sinA[i] = Math.sin((i / NA) * Math.PI * 2);
    }

    const draw = (theta: number, phi: number) => {
      z.fill(0);
      out.fill(" ");
      const cT = Math.cos(theta), sT = Math.sin(theta), cP = Math.cos(phi), sP = Math.sin(phi);
      // Coin radius in rows; chars are taller than wide, so x is stretched.
      const R = Math.min(rows * 0.46, (cols * charW) / charH * 0.42);
      const K2 = 4;
      const K1 = R * K2;
      const aspect = charH / charW;
      const cx = cols / 2;
      const cy = rows / 2;
      // Light from upper left, slightly in front.
      const lx = -0.45, ly = 0.55, lz = 0.7;

      const plot = (x: number, y: number, zz: number, nx: number, ny: number, nz: number, dim: number) => {
        // rotate about Y (flip), then X (tilt)
        const x1 = x * cT + zz * sT;
        const z1 = -x * sT + zz * cT;
        const y2 = y * cP - z1 * sP;
        const z2 = y * sP + z1 * cP;
        const nx1 = nx * cT + nz * sT;
        const nz1 = -nx * sT + nz * cT;
        const ny2 = ny * cP - nz1 * sP;
        const nz2 = ny * sP + nz1 * cP;
        if (nz2 < -0.05) return; // facing away
        const ooz = 1 / (z2 + K2);
        const px = Math.round(cx + K1 * ooz * x1 * aspect);
        const py = Math.round(cy - K1 * ooz * y2);
        if (px < 0 || px >= cols || py < 0 || py >= rows) return;
        const i = px + py * cols;
        if (ooz <= z[i]) return;
        z[i] = ooz;
        const L = Math.max(0, nx1 * lx + ny2 * ly + nz2 * lz) * dim;
        out[i] = RAMP[Math.min(RAMP.length - 1, 1 + Math.floor(L * (RAMP.length - 1.01)))];
      };

      const h = THICK / 2;
      const steps = Math.ceil(R * 1.6);
      for (let ri = 0; ri <= steps; ri++) {
        const r = ri / steps;
        const ring = r > 0.8 && r < 0.87; // engraved inner ring
        const rim = r > 0.93; // raised rim catches more light
        for (let a = 0; a < NA; a++) {
          const u = r * cosA[a];
          const v = r * sinA[a];
          const fDim = ring || stamp(FRONT, u, v) ? 0.35 : rim ? 1.15 : 0.85;
          const bDim = ring || stamp(BACK, -u, v) ? 0.35 : rim ? 1.15 : 0.85;
          plot(u, v, h, 0, 0, 1, fDim);
          plot(u, v, -h, 0, 0, -1, bDim);
        }
      }
      const edge = 8;
      for (let k = 0; k <= edge; k++) {
        const zz = -h + (k / edge) * THICK;
        // reeded edge: alternate brightness around the rim
        for (let a = 0; a < NA; a++) plot(cosA[a], sinA[a], zz, cosA[a], sinA[a], 0, (a >> 2) % 2 ? 0.9 : 0.6);
      }

      let s = "";
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) s += out[x + y * cols];
        s += "\n";
      }
      el.textContent = s;
    };

    measure();

    let theta = 0.35;
    let phi = -0.12;
    let tTheta = theta;
    let tPhi = phi;
    let raf = 0;
    let visible = true;
    let running = false;

    const tick = (t: number) => {
      running = false;
      if (!visible) return;
      if (!hover) {
        tTheta = t * 0.0006;
        tPhi = -0.12;
      }
      theta += (tTheta - theta) * 0.12;
      phi += (tPhi - phi) * 0.12;
      draw(theta, phi);
      if (!hover || Math.abs(tTheta - theta) > 0.002 || Math.abs(tPhi - phi) > 0.002) start();
    };
    const start = () => {
      if (running || reduced) return;
      running = true;
      raf = requestAnimationFrame(tick);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      // Centre of the window = face up; each edge = back. Full width ≈ one flip.
      tTheta = (e.clientX / window.innerWidth - 0.5) * Math.PI * 2 + 0.35;
      tPhi = (e.clientY / window.innerHeight - 0.5) * 0.7 - 0.12;
      start();
    };

    draw(theta, phi);
    const ro = new ResizeObserver(() => {
      measure();
      draw(theta, phi);
    });
    ro.observe(host);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
    });
    io.observe(host);
    if (!reduced) {
      window.addEventListener("pointermove", onMove, { passive: true });
      if (!hover) start();
    }
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return <pre ref={pre} className="ascii-coin" aria-hidden="true" />;
}
