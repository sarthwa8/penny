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

Results on 2026-12-14:

| SWE-chat | Prompts | In p10–p90 range | Typical miss | Rank corr (baseline) |
|---|---|---|---|---|
| All | 80,869 (463 users) | 78% | ×2.4 | 0.64 (0.48) |
| Opus | 65,067 | 78% | ×2.4 | 0.60 (0.44) |
| Sonnet | 10,105 | 78% | ×2.2 | 0.53 (0.37) |
| Fable | 5,231 | 75% | ×2.4 | 0.50 (0.05) |
| Cache warm | 75,641 | 79% | ×2.4 | 0.62 (0.48) |
| Cache expired | 5,228 | 65% | ×2.5 | 0.61 (0.54) |

The minimum held on 100% of warm-cache prompts. Baseline: the user's median
past prompt cost. SWE-chat doesn't split 1-hour from 5-minute cache writes, so
all writes are priced at the 1-hour rate (2× input). After a break of over an
hour the range is weaker (65%), probably because people clear or compact the
session after a break; that's the next thing to improve.

netpreme: the range learned from half the tasks covered 79% of the other half
(aim 80%); from only 20 past tasks, 76%.
