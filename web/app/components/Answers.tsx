"use client";

// The questions Penny answers, each with its real output. One frame, so the
// screenshot stays full width and readable; the questions switch it.

import { useState } from "react";
import { asset } from "@/lib/base";

export interface Answer {
  id: string;
  q: string;
  body: string;
  cmd: string;
  src: string;
  w: number;
  h: number;
  alt: string;
}

export function Answers({ items }: { items: Answer[] }) {
  const [active, setActive] = useState(0);
  const a = items[active];
  return (
    <div className="answers">
      <div className="ans-list" role="tablist" aria-label="What Penny answers">
        {items.map((it, i) => (
          <button
            key={it.id}
            role="tab"
            id={`ans-${it.id}`}
            aria-selected={i === active}
            aria-controls="ans-panel"
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const next = (i + (e.key === "ArrowRight" ? 1 : items.length - 1)) % items.length;
              setActive(next);
              document.getElementById(`ans-${items[next].id}`)?.focus();
            }}
          >
            {it.q}
          </button>
        ))}
      </div>
      <figure className="term" role="tabpanel" id="ans-panel" aria-labelledby={`ans-${a.id}`}>
        <div className="term-bar">
          <span className="term-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="term-title">shop-api — {a.cmd}</span>
        </div>
        <div className="term-body">
          <img key={a.id} src={asset(a.src)} width={a.w} height={a.h} alt={a.alt} />
        </div>
        <figcaption className="ans-cap">
          <p>{a.body}</p>
          <code>{a.cmd}</code>
        </figcaption>
      </figure>
    </div>
  );
}
