// A docs code block of commands, each optionally followed by `# comment`.
// On a wide screen the comments line up in a column, as in a terminal; on a
// phone each comment sits under its command and long commands wrap, so the
// block never scrolls sideways.
export function Code({ children }: { children: string }) {
  const lines = children.split("\n").map((line) => {
    const m = line.match(/^(.*?)\s{2,}(#.*)$/);
    return m ? { cmd: m[1], note: m[2] } : { cmd: line, note: "" };
  });
  return (
    <pre className="code-lines">
      <code>
        {lines.map((l, i) => (
          <span className="line" key={i}>
            <span className="cl-cmd">{l.cmd}</span>
            {l.note && <span className="cl-note">{l.note}</span>}
          </span>
        ))}
      </code>
    </pre>
  );
}
