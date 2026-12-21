# How much of a Codex plan limit does a given amount of work use, and can it
# be predicted? Public Codex logs (fetch_limits.py) record, after every model
# call, the session's running token totals and the plan's 5-hour and weekly
# "used_percent". Per user and window, this pairs tokens spent with
# percentage points used, then asks:
#   1. own history: learn a user's "% per token" from earlier windows,
#      predict later ones;
#   2. a plan prior: learn from the other users on that plan, predict this one;
#   3. does the rate drift over time?
# Tokens are weighted like OpenAI's prices: cached input 0.1×, output 8×
# fresh input, and the fit checks whether those weights hold.
#   python limits_codex.py data/codex_limits
import json, math, os, statistics as st, sys
from collections import defaultdict
from datetime import datetime, timezone

ROOT = sys.argv[1] if len(sys.argv) > 1 else "data/codex_limits"
W_CACHED, W_OUT = 0.1, 8.0

def ts(s):
    try: return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
    except Exception: return None

# one record per token_count event: (user, session, t, tokens, cached, out, plan, model, prim, sec)
events = []
for dirpath, _, files in os.walk(ROOT, followlinks=True):
    user = os.path.relpath(dirpath, ROOT).split(os.sep)[0]  # one dataset ~ one person
    for fn in files:
        if not fn.endswith(".jsonl"): continue
        model = None; sess = os.path.join(dirpath, fn)
        try: fh = open(sess, encoding="utf-8", errors="replace")
        except Exception: continue
        with fh:
            for line in fh:
                if '"turn_context"' in line or '"session_meta"' in line:
                    try:
                        p = json.loads(line).get("payload", {})
                        model = p.get("model") or model
                    except Exception: pass
                    continue
                if '"token_count"' not in line or "used_percent" not in line: continue
                try: o = json.loads(line)
                except Exception: continue
                p = o.get("payload", {}); rl = p.get("rate_limits") or {}; info = p.get("info") or {}
                tot = info.get("total_token_usage")
                t = ts(o.get("timestamp", ""))
                if not tot or t is None: continue
                def w(k):
                    x = rl.get(k)
                    return (x["used_percent"], x.get("window_minutes"), x.get("resets_at")) if isinstance(x, dict) and isinstance(x.get("used_percent"), (int, float)) else None
                events.append(dict(user=user, sess=sess, t=t, inp=tot.get("input_tokens", 0) or 0, cached=tot.get("cached_input_tokens", 0) or 0,
                                   out=(tot.get("output_tokens", 0) or 0), plan=rl.get("plan_type") or "?", model=model or "?",
                                   prim=w("primary"), sec=w("secondary")))

print(f"token_count events with limits: {len(events)}  users: {len(set(e['user'] for e in events))}  sessions: {len(set(e['sess'] for e in events))}")
print("plans:", dict(sorted(((p, sum(1 for e in events if e['plan'] == p)) for p in set(e['plan'] for e in events)), key=lambda x: -x[1])))

# per-call deltas within a session (totals are cumulative)
by_sess = defaultdict(list)
for e in events: by_sess[e["sess"]].append(e)
calls = []  # user, plan, model, t, window key, pct after, weighted tokens of this call, raw parts
for s, es in by_sess.items():
    es.sort(key=lambda e: e["t"]); prev = None
    for e in es:
        if prev:
            di = e["inp"] - prev["inp"]; dc = e["cached"] - prev["cached"]; do = e["out"] - prev["out"]
            if di >= 0 and dc >= 0 and do >= 0 and (di or do):
                fresh = max(0, di - dc)  # input_tokens includes the cached part
                calls.append(dict(user=e["user"], plan=e["plan"], model=e["model"], t=e["t"], fresh=fresh, cached=dc, out=do,
                                  wt=fresh + W_CACHED * dc + W_OUT * do, prim=e["prim"], sec=e["sec"]))
        prev = e
print(f"model calls: {len(calls)}")

def windows(which):
    """Per user and limit window (same resets_at): all calls from every session
    of that user, the % at the first and last call, and the weighted tokens."""
    g = defaultdict(list)
    for c in calls:
        w = c[which]
        if not w or not w[2]: continue
        g[(c["user"], round(w[2] / 60))].append(c)  # resets_at jitters by seconds
    out = []
    for (u, _), cs in g.items():
        cs.sort(key=lambda c: c["t"])
        dp = cs[-1][which][0] - cs[0][which][0]
        wt = sum(c["wt"] for c in cs[1:])  # the first call's tokens are already in its %
        if wt <= 0 or dp < 0: continue
        out.append(dict(user=u, plan=cs[0]["plan"], t=cs[0]["t"], dp=dp, wt=wt, n=len(cs),
                        model=st.mode([c["model"] for c in cs]), fresh=sum(c["fresh"] for c in cs[1:]),
                        cached=sum(c["cached"] for c in cs[1:]), out=sum(c["out"] for c in cs[1:])))
    return out

for which, name in (("prim", "5-hour"), ("sec", "weekly")):
    ws = [w for w in windows(which) if w["dp"] >= 2 or w["wt"] > 2e6]  # whole-point %: skip windows too small to read
    print(f"\n== {name} windows usable: {len(ws)} ==")
    if not ws: continue
    for plan in sorted(set(w["plan"] for w in ws)):
        pw = [w for w in ws if w["plan"] == plan]
        rates = [w["dp"] / (w["wt"] / 1e6) for w in pw if w["dp"] > 0]
        if len(rates) >= 3:
            q = sorted(rates)
            print(f"  {plan:6} windows {len(pw):4} users {len(set(w['user'] for w in pw)):3}  % per 1M weighted tokens: median {st.median(q):7.2f}  p10 {q[len(q)//10]:7.2f}  p90 {q[(9*len(q))//10]:7.2f}")

    # 1. own history: predict each window from the same user's earlier windows (median rate)
    def score(pred_fn, label):
        errs = []; inr = 0; n = 0
        for w in ws:
            p = pred_fn(w)
            if p is None: continue
            lo, mid, hi = p
            n += 1; inr += lo <= w["dp"] <= hi
            errs.append(abs(w["dp"] - mid))
        if n: print(f"  {label:34} windows {n:4}  typical miss {st.median(errs):5.1f} points  in range {100*inr/n:3.0f}%")
    def own(w):
        prior = [x["dp"] / x["wt"] for x in ws if x["user"] == w["user"] and x["plan"] == w["plan"] and x["t"] < w["t"]]
        if len(prior) < 3: return None
        q = sorted(prior); k = len(q)
        return (q[k // 10] * w["wt"], st.median(q) * w["wt"], q[(9 * k) // 10] * w["wt"])
    def plan_prior(w):
        other = [x["dp"] / x["wt"] for x in ws if x["user"] != w["user"] and x["plan"] == w["plan"]]
        if len(other) < 5: return None
        q = sorted(other); k = len(q)
        return (q[k // 10] * w["wt"], st.median(q) * w["wt"], q[(9 * k) // 10] * w["wt"])
    def flat(w):  # baseline: this user's usual points per window, ignoring tokens
        prior = [x["dp"] for x in ws if x["user"] == w["user"] and x["plan"] == w["plan"] and x["t"] < w["t"]]
        if len(prior) < 3: return None
        q = sorted(prior); k = len(q)
        return (q[k // 10], st.median(q), q[(9 * k) // 10])
    score(flat, "baseline: your usual window")
    score(own, "tokens × your own rate")
    score(plan_prior, "tokens × other users' plan rate")

    # 3. drift: monthly median rate per plan
    by_m = defaultdict(list)
    for w in ws:
        if w["dp"] > 0: by_m[(w["plan"], datetime.fromtimestamp(w["t"], timezone.utc).strftime("%Y-%m"))].append(w["dp"] / (w["wt"] / 1e6))
    print("  drift, median % per 1M weighted tokens by month:")
    for (plan, m), r in sorted(by_m.items()):
        if len(r) >= 3: print(f"    {plan:6} {m}  {st.median(r):7.2f}  (n={len(r)})")

    # do OpenAI's price weights hold? least squares of points on the three token kinds
    try:
        import numpy as np
        X = np.array([[w["fresh"], w["cached"], w["out"]] for w in ws]) / 1e6; y = np.array([w["dp"] for w in ws])
        for plan in sorted(set(w["plan"] for w in ws)):
            m = np.array([w["plan"] == plan for w in ws])
            if m.sum() < 15: continue
            b, *_ = np.linalg.lstsq(X[m], y[m], rcond=None)
            print(f"  fit {plan}: points per 1M  fresh {b[0]:.2f}  cached {b[1]:.3f}  output {b[2]:.2f}  → cached/fresh {b[1]/b[0] if b[0] else float('nan'):.2f}, output/fresh {b[2]/b[0] if b[0] else float('nan'):.1f}")
    except ImportError:
        pass
