# Backtest "if you keep working for another hour" (src/forecast/nextHour.ts) on
# SWE-chat's real Claude Code sessions.
#
# One sample per follow-up prompt whose session was still active 60 minutes
# later with no pause over 30 minutes: that is what "keep working" means.
# Users are split in two by a hash. The method and the starting point (PRIOR)
# come from the first half only; the scores are for the second half. Each hour
# is forecast only from that user's hours that had already finished.
# Needs data/swechat_tokens.parquet (fetch.py).  pip install duckdb numpy
import bisect, hashlib, math, os
from collections import defaultdict
import duckdb, numpy as np

here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, "swechat.py")).read()
exec(src[src.index("P = {"):src.index("def fam")])  # P and rate(): one price table for both backtests

HOUR, MAX_PAUSE, MIN_AGE = 3600, 1800, 900
PRIOR_WEIGHT, QS = 50, np.linspace(.025, .975, 20)
is_dev = lambda u: int(hashlib.md5(str(u).encode()).hexdigest(), 16) % 2 == 0

# ---- sessions: priced calls and real prompts ----
sessions, seen = {}, set()
cur = duckdb.connect().execute("""
 SELECT user_id, session_id, role, is_conversational, response_id, model, epoch(timestamp),
   coalesce(input_tokens,0), coalesce(output_tokens,0), coalesce(cache_creation_input_tokens,0), coalesce(cache_read_input_tokens,0)
 FROM 'data/swechat_tokens.parquet' WHERE agent='Claude Code' AND timestamp IS NOT NULL
 ORDER BY session_id, timestamp, turn_number, content_block_index""")
while rows := cur.fetchmany(500_000):
    for u, sid, role, conv, rid, model, ts, i, o, cw, cr in rows:
        s = sessions.setdefault(sid, (u, [], []))
        if role == "user" and conv: s[1].append(ts)
        elif role == "assistant" and rid and (i or o or cw or cr):
            if rid in seen: continue
            seen.add(rid); r = rate(model)
            if r: s[2].append((ts, (i*r[0] + o*r[1] + cr*r[2] + cw*r[0]*2)/1e6, i+cw+cr, model))

# ---- one sample per hour of steady work ----
users, prompts_seen = defaultdict(list), 0
for u, prompts, calls in sessions.values():
    ct = [c[0] for c in calls]; cum = np.concatenate([[0], np.cumsum([c[1] for c in calls])])
    ev = sorted(ct + prompts)
    for p in prompts:
        k = bisect.bisect_right(ct, p)
        if k == 0 or calls[k-1][2] <= 0: continue
        prompts_seen += 1
        if ev[-1] <= p + HOUR: continue
        j = bisect.bisect_left(ev, p); gap = 0
        while ev[j] <= p + HOUR: gap = max(gap, ev[j+1] - ev[j]); j += 1
        cost = cum[bisect.bisect_right(ct, p + HOUR)] - cum[k]
        if gap > MAX_PAUSE or cost <= 0: continue
        age = p - ev[0]; recent = cum[k] - cum[bisect.bisect_right(ct, p - HOUR)]
        last = recent / min(age, HOUR) * HOUR if age >= MIN_AGE and recent > 0 else None
        users[u].append(dict(t=p, ctx=calls[k-1][2], price=calls[k-1][2] * rate(calls[k-1][3])[2] / 1e6, cost=cost, last=last))
for v in users.values(): v.sort(key=lambda w: w["t"])
dev = [u for u in users if is_dev(u)]; test = [u for u in users if not is_dev(u)]
print(f"{sum(map(len, users.values()))} hours of steady work, from {prompts_seen} follow-up prompts; {len(dev)} users to build on, {len(test)} held out\n")

def wq(r, w, q):
    o = np.argsort(r, kind="stable"); c = np.cumsum(w[o]); return np.interp(q, (c - w[o]/2) / c[-1], r[o])

def evaluate(name, a, b, show_parts=False):
    """hour = price^a * last^b * multiple; price^a alone when there is no last hour"""
    def scale(w, paced): return w["price"]**a * (w["last"]**b if paced else 1)
    def resid(u, paced): return [math.log(w["cost"] / scale(w, paced)) for w in users[u] if not paced or w["last"]]
    prior = {}
    for paced in (False, True):
        rs = [resid(u, paced) for u in dev]
        prior[paced] = wq(np.concatenate([np.array(r) for r in rs if r]), np.concatenate([np.full(len(r), 1/len(r)) for r in rs if r]), QS)
    out = []
    for u in test:
        v = users[u]; t = np.array([w["t"] for w in v])
        r0 = np.array(resid(u, False)); r1 = np.array([math.log(w["cost"] / scale(w, True)) if w["last"] else np.nan for w in v])
        for i, w in enumerate(v):
            paced = bool(b and w["last"]); m = np.searchsorted(t, t[i] - HOUR, side="right")
            h = r1[:m][~np.isnan(r1[:m])] if paced else r0[:m]
            q = wq(np.concatenate([h, prior[paced]]), np.concatenate([np.ones(len(h)), np.full(20, PRIOR_WEIGHT/20)]), [.1, .5, .9])
            out.append((u, w, *np.maximum(np.exp(q) * scale(w, paced), w["price"]), len(h)))
    report(name, out)
    if show_parts:
        for label, f in (("  no history of their own yet", lambda x: x[5] == 0), ("  1-19 earlier samples", lambda x: 0 < x[5] < 20), ("  20+ earlier samples", lambda x: x[5] >= 20),
                         ("  under 60k loaded", lambda x: x[1]["ctx"] < 60e3), ("  60-150k loaded", lambda x: 60e3 <= x[1]["ctx"] < 150e3), ("  over 150k loaded", lambda x: x[1]["ctx"] >= 150e3)):
            report(label, [x for x in out if f(x)])
        print("\nPRIOR for nextHour.ts"); print("  paced", np.round(prior[True], 3).tolist()); print("  plain", np.round(prior[False], 3).tolist())

def report(name, o):
    # users count by the square root of their hours, so a few heavy users don't decide the score
    n = defaultdict(int)
    for x in o: n[x[0]] += 1
    w = np.array([n[x[0]]**-.5 for x in o]); w /= w.sum()
    y, lo, mid, hi = (np.array(z) for z in ([x[1]["cost"] for x in o], [x[2] for x in o], [x[3] for x in o], [x[4] for x in o]))
    err = np.abs(np.log(y / mid)); s = np.argsort(err); miss = math.exp(err[s][np.searchsorted(np.cumsum(w[s]), .5)])
    rank = np.corrcoef(np.argsort(np.argsort(mid)), np.argsort(np.argsort(y)))[0, 1]
    print(f"{name:32} hours {len(o):5}  users {len(n):3}  in range {(w*((y>=lo)&(y<=hi))).sum()*100:3.0f}%  over {(w*(y>hi)).sum()*100:3.0f}%  typical miss x{miss:.2f}  rank corr {rank:.2f}  high/low x{np.median(hi/lo):.1f}")

evaluate("your usual hour", 0, 0)
evaluate("in proportion to what's loaded", 1, 0)
evaluate("sqrt(loaded)", .5, 0)
evaluate("sqrt(loaded) x last hour^1/4", .5, .25, show_parts=True)
