# External backtests for `penny estimate`

`scripts/backtest-estimate.ts` tests the forecast on your own Claude Code
history. These scripts test the same method on public data:

- **swechat.py**: [SWE-chat](https://huggingface.co/datasets/SALT-NLP/SWE-chat)
  (ODC-BY), real developers' Claude Code sessions. For each user, every prompt
  is forecast only from that user's earlier prompts, as Penny does on their
  machine.
- **netpreme.py**: [netpreme/coding_agent_traces](https://huggingface.co/datasets/netpreme/coding_agent_traces)
  (MIT), 731 Claude Code + Opus 4.7 sessions of one benchmark task each. Tests
  the "fresh session's first message" range.

```bash
pip install duckdb huggingface_hub
python fetch.py      # SWE-chat needs its terms accepted and `hf auth login`
python swechat.py
python netpreme.py
pip install numpy && python nexthour.py
python promptwords.py   # add --export to regenerate src/forecast/wordModel.ts
```

Results on 2026-12-14, with `swechat.py` an exact port of `forecast()`:

| SWE-chat | Prompts | In p10–p90 range | Typical miss | Rank corr (baseline) | Minimum held |
|---|---|---|---|---|---|
| All | 80,541 (463 users) | 78% | ×2.3 | 0.64 (0.48) | 100% |
| Opus | 64,851 | 79% | ×2.3 | 0.61 (0.44) | 100% |
| Sonnet | 10,023 | 78% | ×2.1 | 0.54 (0.37) | 100% |
| Fable | 5,202 | 75% | ×2.3 | 0.50 (0.04) | 100% |
| Cache warm | 75,357 | 78% | ×2.4 | 0.62 (0.48) | 100% |
| Cache expired | 5,184 | 81% | ×1.4 | 0.75 (0.54) | 100% |

Baseline: the user's median past prompt cost. SWE-chat doesn't split 1-hour
from 5-minute cache writes, so all writes are priced at the 1-hour rate (2×
input).

After a break of over an hour, about 1 in 5 messages still hit the cache
(another session with the same context can keep it warm), and people rarely
clear or compact the session. Penny used to treat a full re-load as the
minimum, which held only 70% of the time and put 56% of these prompts in the
range. Now the minimum stays a cache read, the re-load cost is shown apart,
and when warm history stands in for cold the low end assumes the cache
survived: 81% in range, minimum held 100%.

netpreme: the range learned from half the tasks covered 79% of the other half
(aim 80%); from only 20 past tasks, 76%.

## The next hour (`nexthour.py`)

Tests "if you keep working here for another hour" (`src/forecast/nextHour.ts`).
A sample is a follow-up prompt whose session was still active an hour later
with no pause over 30 minutes: 28,983 of 109,191 prompts. The method and the
starting point for new users were chosen on 138 users, then scored on 150
others (9,845 samples). Results on 2026-12-15:

| Held-out users | In p10–p90 range | Over the range | Typical miss | Rank corr | High ÷ low |
|---|---|---|---|---|---|
| Baseline: your usual hour | 81% | 11% | ×1.73 | 0.47 | ×8.0 |
| In proportion to what's loaded | 81% | 8% | ×1.67 | 0.65 | ×7.2 |
| √ of what's loaded | 81% | 11% | ×1.56 | 0.67 | ×5.9 |
| **√ of what's loaded × last hour^¼ (used)** | 81% | 9% | ×1.52 | 0.71 | ×5.7 |
| …with no history of their own yet | 80% | 12% | ×1.60 | 0.64 | ×6.8 |
| …under 60k tokens loaded | 75% | 16% | ×1.73 | 0.37 | ×6.7 |

Every row lands near 80% because the ranges are built to; what the method buys
is a narrower range and a better middle. Limits: samples from one session
overlap, so there are fewer independent hours than the counts suggest; users
count by the square root of their samples, so heavy users don't decide the
score; and it says nothing about hours with a long break. It is weakest early
in a session (under 60k loaded).

## The prompt's wording (`promptwords.py`)

Does what you type change what the next message costs, once the session's
size, the model and your habits are known? A little. A ridge model of which
words appear (the 500 most common words and word pairs) plus a few shapes
(length, a greeting or "go on", a question, file paths, code, a numbered list)
was fit on 231 users and scored on 232 others. Each user's past multiples are
divided by their own prompts' factors, and the range for a new prompt is those
leftovers times its factor (`src/forecast/words.ts`). Results on 2026-12-21:

| Held-out users (24,406 prompts) | In p10–p90 range | Over the range | Typical miss | High ÷ low | Rank corr |
|---|---|---|---|---|---|
| Your usual multiple | 78% | 11% | ×2.19 | ×18.2 | 0.667 |
| … and the prompt's wording | 78% | 11% | ×2.04 | ×14.6 | 0.709 |

The words explain about 7% of what's left (held-out R²; a full bag of words
reaches ~10%, the hand-picked shapes alone ~3%). So the range stays wide: the
agent's own choices, not the wording, drive most of the spread. But it moves
the right way: "what does this function do?" ×0.6, "Hello, Claude" ×0.8,
"continue" ×2.1, "implement auth across the whole codebase, with tests, and
run them" ×3.2. `fetch.py` keeps the first 2,000 characters of each prompt for
this; the repo holds none of them (the parity vectors are synthetic).
