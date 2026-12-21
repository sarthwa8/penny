"use client";

// A small 3D penny drawn in ASCII on a canvas. The cursor's position across
// the window turns it: centre shows the face (stamped ">_"), the edges show
// the back (stamped "¢"), and vertical movement tilts it. Touch devices get a
// slow idle spin; reduced motion gets one still frame.
//
// Each frame: sample points on both faces and the reeded rim, rotate them,
// keep the nearest per character cell, light it (soft diffuse light),
// then draw a character whose shape AND colour follow the brightness, from
// dark copper through the site accent to a pale highlight.

import { useEffect, useRef } from "react";

const RAMP = " .:-=+*#%@";
const THICK = 0.12;
const DOME = 0.45; // how curved the faces look
const CELL_W = 5; // css px per character
const CELL_H = 8;

// 9x9 stamps, "#" = raised relief.
const FRONT = [
  ".........",
  ".##......",
  "..##.....",
  "...##....",
  "..##.....",
  ".##......",
  ".....####",
  ".........",
  ".........",
];
const BACK = [
  "....#....",
  "..#####..",
  ".##.#....",
  ".#..#....",
  ".#..#....",
  ".##.#....",
  "..#####..",
  "....#....",
  ".........",
];
const S = 0.5; // the stamp spans [-S, S] in coin units

function engraved(bitmap: string[], u: number, v: number): boolean {
  if (u < -S || u >= S || v <= -S || v > S) return false;
  const col = Math.floor(((u + S) / (2 * S)) * 9);
  const row = Math.floor(((S - v) / (2 * S)) * 9);
  return bitmap[row][col] === "#";
}

// brightness 0..1 -> colour, dark copper -> accent -> pale highlight
// "paper" keeps every shade dark enough to read on a light page
const STOPS: Record<"night" | "paper", [number, number[]][]> = {
  night: [
    [0, [70, 42, 26]],
    [0.45, [166, 102, 58]],
    [0.75, [217, 146, 90]],
    [1, [255, 226, 196]],
  ],
  paper: [
    [0, [88, 44, 18]],
    [0.45, [140, 66, 24]],
    [0.75, [184, 92, 36]],
    [1, [216, 124, 58]],
  ],
};

function palette(steps: number, tone: "night" | "paper"): string[] {
  const stops = STOPS[tone];
  const out: string[] = [];
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const [t0, c0] = stops[k];
    const [t1, c1] = stops[k + 1];
    const f = (t - t0) / (t1 - t0);
    const c = c0.map((x, j) => Math.round(x + (c1[j] - x) * f));
    out.push(`rgb(${c[0]},${c[1]},${c[2]})`);
  }
  return out;
}

export function AsciiCoin({ tone = "night" }: { tone?: "night" | "paper" }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hover = window.matchMedia("(hover: hover)").matches;
    const LEVELS = 24;
    const colors = palette(LEVELS, tone);
    const font = getComputedStyle(canvas).fontFamily || "monospace";

    let cols = 0;
    let rows = 0;
    let depth = new Float32Array(0);
    let light = new Float32Array(0);

    const resize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = `600 ${CELL_H}px ${font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      cols = Math.floor(w / CELL_W);
      rows = Math.floor(h / CELL_H);
      depth = new Float32Array(cols * rows);
      light = new Float32Array(cols * rows);
    };

    const NA = 540;
    const cosA = new Float32Array(NA);
    const sinA = new Float32Array(NA);
    for (let i = 0; i < NA; i++) {
      cosA[i] = Math.cos((i / NA) * Math.PI * 2);
      sinA[i] = Math.sin((i / NA) * Math.PI * 2);
    }

    // soft key light from the upper left, plus a glint that sweeps across the
    // metal as the coin turns (Blinn-Phong, viewer looking down -z)
    const Ln = Math.hypot(-0.4, 0.5, 0.8);
    const lx = -0.4 / Ln, ly = 0.5 / Ln, lz = 0.8 / Ln;
    const Hn = Math.hypot(lx, ly, lz + 1);
    const hx = lx / Hn, hy = ly / Hn, hz = (lz + 1) / Hn;

    const draw = (theta: number, phi: number) => {
      depth.fill(0);
      light.fill(-1);
      const cT = Math.cos(theta), sT = Math.sin(theta), cP = Math.cos(phi), sP = Math.sin(phi);
      const aspect = CELL_H / CELL_W;
      const R = Math.min(rows * 0.45, (cols / aspect) * 0.45);
      const K2 = 5;
      const K1 = R * K2;
      const cx = cols / 2 - 0.5;
      const cy = rows / 2 - 0.5;

      const plot = (x: number, y: number, z: number, nx: number, ny: number, nz: number, albedo: number) => {
        const nl = 1 / Math.hypot(nx, ny, nz);
        nx *= nl; ny *= nl; nz *= nl;
        const x1 = x * cT + z * sT;
        const z1 = -x * sT + z * cT;
        const y2 = y * cP - z1 * sP;
        const z2 = y * sP + z1 * cP;
        const nx1 = nx * cT + nz * sT;
        const nz1 = -nx * sT + nz * cT;
        const ny2 = ny * cP - nz1 * sP;
        const nz2 = ny * sP + nz1 * cP;
        if (nz2 < 0) return;
        const ooz = 1 / (z2 + K2);
        const px = Math.round(cx + K1 * ooz * x1 * aspect);
        const py = Math.round(cy - K1 * ooz * y2);
        if (px < 0 || px >= cols || py < 0 || py >= rows) return;
        const i = px + py * cols;
        if (ooz <= depth[i]) return;
        depth[i] = ooz;
        const diff = Math.max(0, nx1 * lx + ny2 * ly + nz2 * lz);
        const spec = Math.pow(Math.max(0, nx1 * hx + ny2 * hy + nz2 * hz), 28);
        light[i] = Math.min(1, 0.14 + albedo * 0.7 * diff + spec * 0.55 * albedo);
      };

      const h = THICK / 2;
      const steps = Math.ceil(R * 2.2);
      for (let ri = 0; ri <= steps; ri++) {
        const r = ri / steps;
        const ring = r > 0.78 && r < 0.85;
        const rim = r > 0.92;
        for (let a = 0; a < NA; a++) {
          const u = r * cosA[a];
          const v = r * sinA[a];
          // a slightly domed face, so light and the glint travel across it
          const nu = u * DOME, nv = v * DOME;
          const field = rim ? 1.05 : 0.7;
          const f = engraved(FRONT, u, v) ? 1.6 : ring ? 1.15 : field;
          const b = engraved(BACK, -u, v) ? 1.6 : ring ? 1.15 : field;
          plot(u, v, h, nu, nv, 1, f);
          plot(u, v, -h, nu, nv, -1, b);
        }
      }
      for (let k = 0; k <= 6; k++) {
        const z = -h + (k / 6) * THICK;
        for (let a = 0; a < NA; a++) plot(cosA[a], sinA[a], z, cosA[a], sinA[a], 0, (a >> 1) % 2 ? 0.95 : 0.6);
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // draw grouped by colour so fillStyle changes at most LEVELS times
      for (let lv = 0; lv < LEVELS; lv++) {
        ctx.fillStyle = colors[lv];
        for (let i = 0; i < light.length; i++) {
          const L = light[i];
          if (L < 0) continue;
          if (Math.min(LEVELS - 1, Math.floor(L * LEVELS)) !== lv) continue;
          const ch = RAMP[2 + Math.min(RAMP.length - 3, Math.floor(L * (RAMP.length - 2)))];
          ctx.fillText(ch, (i % cols) * CELL_W + CELL_W / 2, Math.floor(i / cols) * CELL_H + CELL_H / 2);
        }
      }
    };

    resize();

    // it arrives edge-on and spins into place once
    let theta = reduced ? 0.3 : -Math.PI * 2.5;
    let phi = -0.15;
    let tTheta = 0.3;
    let tPhi = phi;
    let raf = 0;
    let running = false;
    let visible = true;
    let lastMove = -1e9;
    let restTheta = 0.3;
    let spin = 0; // whole turns added by sent prompts
    let dragging = false;
    let dragX = 0;
    let vel = 0; // rad per frame, from a flick

    const tick = (t: number) => {
      running = false;
      if (!visible) return;
      if (dragging) {
        // the finger holds it
      } else if (Math.abs(vel) > 0.002) {
        // a flick: coast and slow down, then settle where it stopped
        theta += vel;
        vel *= 0.955;
        tTheta = restTheta = theta - spin;
        lastMove = t;
      } else if (!hover) {
        tTheta = restTheta + Math.sin(t * 0.0006) * 0.5;
        tPhi = -0.15 + Math.sin(t * 0.0005) * 0.1;
      } else if (t - lastMove > 2500) {
        // the mouse is resting: sway gently around where it left the coin
        tTheta = restTheta + Math.sin((t - lastMove) * 0.0009) * 0.35;
      }
      if (!dragging) theta += (tTheta + spin - theta) * 0.055;
      phi += (tPhi - phi) * 0.08;
      draw(theta, phi);
      start();
    };
    const start = () => {
      if (running || reduced) return;
      running = true;
      raf = requestAnimationFrame(tick);
    };

    const onDown = (e: PointerEvent) => {
      dragging = true;
      dragX = e.clientX;
      vel = 0;
      canvas.setPointerCapture(e.pointerId);
      start();
    };
    const onDrag = (e: PointerEvent) => {
      if (!dragging) return;
      const d = ((e.clientX - dragX) / canvas.clientWidth) * Math.PI * 1.6;
      dragX = e.clientX;
      theta += d;
      vel = vel * 0.5 + d * 0.5;
      start();
    };
    const onUp = () => {
      dragging = false;
      restTheta = tTheta = theta - spin;
      lastMove = performance.now();
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || dragging || Math.abs(vel) > 0.002) return;
      tTheta = (e.clientX / window.innerWidth - 0.5) * Math.PI * 2 + 0.3;
      tPhi = (e.clientY / window.innerHeight - 0.5) * 0.8 - 0.15;
      restTheta = tTheta;
      lastMove = performance.now();
      start();
    };

    // a prompt sent in the box below spends the coin: it flips over
    const onSend = () => {
      spin += Math.PI * 2;
      start();
    };

    draw(theta, phi);
    const ro = new ResizeObserver(() => {
      resize();
      draw(theta, phi);
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
    });
    io.observe(canvas);
    if (!reduced) {
      window.addEventListener("pointermove", onMove, { passive: true });
      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("pointermove", onDrag);
      canvas.addEventListener("pointerup", onUp);
      canvas.addEventListener("pointercancel", onUp);
      window.addEventListener("penny:send", onSend);
      start();
    }
    // the mono font may load after the first frame
    document.fonts?.ready.then(() => {
      resize();
      draw(theta, phi);
    });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onDrag);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      window.removeEventListener("penny:send", onSend);
    };
  }, [tone]);

  return <canvas ref={ref} className="ascii-coin" aria-hidden="true" title="Drag to spin" />;
}
