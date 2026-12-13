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
