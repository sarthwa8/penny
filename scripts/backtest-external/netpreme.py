# Backtest Penny's "fresh session's first message" band on netpreme's
# 731 Claude Code + Opus 4.7 sessions (one task prompt each, SWE-bench Pro).
import duckdb, json, random, statistics as st
IN, OUT, READ, WRITE1H = 5, 25, 0.5, 10  # $/M, claude-opus-4-7 in pricing.ts
rows = duckdb.sql("SELECT instance_id, turns FROM 'data/netpreme/opus-pro/train-00000-of-00001.parquet'").fetchall()
costs, calls = [], []
for _, turns in rows:
    c = 0.0
    for t in turns:
        t = json.loads(t) if isinstance(t, str) else t
        new = t.get("isl_new", 0); isl = t.get("isl", new); osl = t.get("osl", 0)
        c += (max(0, isl - new) * READ + new * WRITE1H + osl * OUT) / 1e6
    costs.append(c); calls.append(len(turns))
q = lambda xs, p: sorted(xs)[min(len(xs) - 1, int(p * len(xs)))]
print(f"sessions {len(costs)}  API calls/session median {st.median(calls)}")
print(f"cost per task  p10 ${q(costs,.1):.2f}  p50 ${q(costs,.5):.2f}  p90 ${q(costs,.9):.2f}  max ${max(costs):.2f}  p90/p10 x{q(costs,.9)/q(costs,.1):.1f}")
random.seed(1); cover = []; width = []
for _ in range(200):
    xs = costs[:]; random.shuffle(xs); h = len(xs) // 2
    train, test = xs[:h], xs[h:]
    lo, hi = q(train, .1), q(train, .9)
    cover.append(sum(lo <= x <= hi for x in test) / len(test)); width.append(hi / lo)
print(f"p10-p90 band learned from half, tested on the other half: covers {st.mean(cover)*100:.0f}% (target 80%), band width x{st.mean(width):.1f}")
for n in (20, 50):
    cv = []
    for _ in range(500):
        xs = random.sample(costs, n + 200); train, test = xs[:n], xs[n:]
        lo, hi = q(train, .1), q(train, .9)
        cv.append(sum(lo <= x <= hi for x in test) / len(test))
    print(f"learned from only {n} past tasks: covers {st.mean(cv)*100:.0f}% on average (worst decile {sorted(cv)[len(cv)//10]*100:.0f}%)")
