---
description: This session right now — tokens loaded, spend, whether the cache is warm, and the least your next message costs (Penny)
allowed-tools: Bash(bash:*)
---

!`bash "${CLAUDE_PLUGIN_ROOT}/scripts/penny.sh" cost 2>&1`

Summarize this in two or three plain sentences. If the cache is cold or about to expire on a large session, say what that costs and that a fresh session (after `/penny:handoff`) avoids re-loading it. Costs are at API prices: on a subscription plan they show how heavy the work is, not a bill. Report only what Penny printed.
