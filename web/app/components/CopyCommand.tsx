"use client";

import { Fragment, useState } from "react";

export function CopyCommand({ command, label }: { command: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="cmd">
      <span className="prompt" aria-hidden="true">
        $
      </span>
      <code>
        {/* a long command breaks only after "&&", never inside a command */}
        {command.split(" && ").map((part, i, all) => (
          <Fragment key={i}>
            {i > 0 && " "}
            <span className="cmd-part">{i < all.length - 1 ? `${part} &&` : part}</span>
          </Fragment>
        ))}
      </code>
      <button
        type="button"
        aria-label={label ?? `Copy ${command}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(command);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            // clipboard blocked; the command is still selectable
          }
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
