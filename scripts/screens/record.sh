#!/usr/bin/env bash
# Re-record the homepage terminal screenshots (web/public/screens/*.png)
# against a synthetic sample project. Needs vhs (brew install vhs).
#
#   npm run build && scripts/screens/record.sh
set -euo pipefail

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="${TMPDIR:-/tmp}/penny-screens"
OUT="$REPO/web/public/screens"
node "$REPO/scripts/screens/make-fixtures.mjs" "$WORK" >/dev/null

THEME='{ "name": "pennyshot", "background": "#16171E", "foreground": "#ECECEC", "cursor": "#5FD38D", "selection": "#2A2C33", "black": "#16171E", "red": "#E7614E", "green": "#5FD38D", "yellow": "#E7A445", "blue": "#5B8DD6", "magenta": "#C08AD0", "cyan": "#D9925A", "white": "#ECECEC", "brightBlack": "#8B8D92", "brightRed": "#F07A68", "brightGreen": "#7FD192", "brightYellow": "#F0B860", "brightBlue": "#7AA6E6", "brightMagenta": "#D3A2E0", "brightCyan": "#EDCB79", "brightWhite": "#FFFFFF" }'

# shot <name> <width> <height> <command>
shot() {
  local name=$1 w=$2 h=$3 cmd=$4 tape="$WORK/$1.tape"
  cat >"$tape" <<EOF
Output "$WORK/$name.gif"
Set Shell "bash"
Set FontSize 16
Set Width $w
Set Height $h
Set Padding 26
Set Theme $THEME
Hide
Type \`penny() { node '$REPO/dist/cli.js' "\$@"; } && export HOME='$WORK/home' CODEX_HOME='$WORK/home/.codex' && cd '$WORK/shop-api' && PS1='\[\e[38;5;245m\]shop-api\[\e[0m\] \$ ' && clear\`
Enter
Sleep 600ms
Show
Type \`$cmd\`
Enter
Sleep 2500ms
Screenshot "$WORK/$name.png"
Sleep 200ms
EOF
  vhs "$tape" >/dev/null 2>&1
  cp "$WORK/$name.png" "$OUT/$name.png"
  echo "recorded $name.png"
}

shot overview 1020 500 'penny'
shot usage 960 470 'penny usage'
shot estimate 1020 330 'penny estimate'
shot blame 1100 300 'penny blame src/orders.ts'
shot memory 1020 200 'penny memory add "use pnpm, never npm"'
