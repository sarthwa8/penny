# Backtest penny estimate on SWE-chat's real Claude Code sessions, with an
# exact port of forecast() in src/forecast/forecast.ts. Per user, in time
# order: each prompt is forecast only from that user's earlier prompts, as
# Penny does on their machine. A prompt is "cold" after > 60 min without a
# reply (Claude Code's 1-hour cache).
import duckdb, math, statistics as st, sys
from collections import defaultdict
P = {  # $/M: in, out, read ; 1h write = 2x in  (src/cost/pricing.ts)
 "claude-fable-5-2":(8,40,.2),"claude-fable-5":(10,50,1),"claude-mythos-5":(10,50,1),
 "claude-opus-5-5":(4,20,.2),"claude-opus-5":(5,25,.5),"claude-opus-4-5":(5,25,.5),"claude-opus-4-6":(5,25,.5),
 "claude-opus-4-7":(5,25,.5),"claude-opus-4-8":(5,25,.5),"claude-opus-4":(15,75,1.5),
 "claude-sonnet-5-5":(2,10,.1),"claude-sonnet-5":(2,10,.2),"claude-sonnet-4":(3,15,.3),
 "claude-haiku-5-5":(.1,.5,.01),"claude-haiku-4-5":(1,5,.1),"claude-3-7-sonnet":(3,15,.3),"claude-3-5-haiku":(.8,4,.08)}
def rate(m):
    best=None
    for k,v in P.items():
        if m and m.startswith(k) and (best is None or len(k)>len(best[0])): best=(k,v)
    return best[1] if best else None
def fam(m):
    for f in ("opus","sonnet","haiku","fable","mythos"):
        if f in (m or ""): return f
    return "other"

con = duckdb.connect()
rows = con.sql("""
 SELECT user_id, session_id, role, is_conversational, response_id, model, timestamp,
        input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens
 FROM 'data/swechat_tokens.parquet'
 WHERE agent='Claude Code' AND timestamp IS NOT NULL
 ORDER BY session_id, timestamp, turn_number, content_block_index""").fetchall()

turns = []  # (user, ts, model, ctx, cold, cost)
seen = set(); cur = None
def close():
    if cur and cur["cost"] > 0 and cur["model"] and cur["ctx"] > 0: turns.append(cur)
sess = None; last_ctx = 0; last_ts = None
from datetime import datetime
def t(s):
    try: return datetime.fromisoformat(str(s).replace("Z","+00:00")).timestamp()
    except Exception: return None
for u, sid, role, conv, rid, model, ts, i, o, cw, cr in rows:
    if sid != sess:
        close(); cur=None; sess=sid; last_ctx=0; last_ts=None
    tt = t(ts)
    if role == "user" and conv:
        close()
        gap = (tt - last_ts)/60 if (tt and last_ts) else None
        cur = {"user":u, "ts":tt, "model":None, "ctx":last_ctx, "cold": gap is not None and gap > 60, "cost":0.0, "first": last_ts is None}
    elif role == "assistant" and rid and (i or o or cw or cr):
        if rid in seen: continue
        seen.add(rid)
        r = rate(model)
        if not r: continue
        i, o, cw, cr = (x or 0 for x in (i, o, cw, cr))
        c = (i*r[0] + o*r[1] + cr*r[2] + cw*r[0]*2)/1e6
        last_ctx = i + cw + cr; last_ts = tt
        if cur is not None:
            cur["cost"] += c
            if not cur["model"]: cur["model"] = model
close()


def quant(xs):
    s=sorted(xs); n=len(s)
    def qq(p):
        i=(n-1)*p; lo=int(i); hi=min(n-1,lo+1); return s[lo]+(s[hi]-s[lo])*(i-lo)
    return (qq(.1),qq(.5),qq(.9))

def predict(tn, hist):
    """forecast(): (low, typical, high, floor) or None without 20 samples"""
    r=rate(tn["model"]); ctx=tn["ctx"]; cold=tn["cold"]
    price=ctx*r[2]/1e6                      # contextPrice: re-reading the context
    floor=price                             # floorCost(state, false), even when cold
    reload=ctx*r[0]*2/1e6-price if cold else 0
    def ms(model, c): return [m for (mo,cc,m) in hist if (model is None or mo==model) and cc==c]
    opts=[(ms(tn["model"],cold),0),(ms(tn["model"],False) if cold else [],reload),
          (ms(None,cold),0),(ms(None,False) if cold else [],reload)]
    pick=next(((m,e) for m,e in opts if len(m)>=20),None)
    if not pick: return None
    (p10,p50,p90),extra=quant(pick[0]),pick[1]
    at=lambda m: max(m*price+extra, floor)
    low=max(p10*price, floor) if extra>0 else at(p10)
    return low, at(p50), at(p90), floor

def rank(xs):
    o=sorted(range(len(xs)), key=lambda i: xs[i]); r=[0]*len(xs)
    for k,i in enumerate(o): r[i]=k
    return r
def spearman(a,b):
    ra,rb=rank(a),rank(b); n=len(a); m=(n-1)/2
    num=sum((x-m)*(y-m) for x,y in zip(ra,rb)); den=math.sqrt(sum((x-m)**2 for x in ra)*sum((y-m)**2 for y in rb))
    return num/den if den else 0

by_user=defaultdict(list)
for tn in turns:
    if not tn["first"]: by_user[tn["user"]].append(tn)
res=[]   # (family, cold, actual, low, typical, high, floor, baseline)
for u,ts in by_user.items():
    ts.sort(key=lambda x: x["ts"] or 0); hist=[]; costs=[]
    for tn in ts:
        price=tn["ctx"]*rate(tn["model"])[2]/1e6
        if price<=0: continue
        p=predict(tn,hist)
        if p: res.append((fam(tn["model"]),tn["cold"],tn["cost"])+p+(st.median(costs),))
        hist.append((tn["model"],tn["cold"],tn["cost"]/price)); costs.append(tn["cost"])

def report(name, rs):
    if len(rs)<50: return
    act=[r[2] for r in rs]
    cov=sum(r[3]<=r[2]<=r[5] for r in rs)/len(rs)
    miss=math.exp(st.median(abs(math.log(r[2]/r[4])) for r in rs if r[2]>0))
    fl=sum(r[2]>=r[6]*0.999 for r in rs)/len(rs)
    print(f"{name:14} prompts {len(rs):6}  in range {cov*100:4.0f}%  typical miss x{miss:.1f}  rank corr {spearman([r[4] for r in rs],act):.2f} (baseline {spearman([r[7] for r in rs],act):.2f})  minimum held {fl*100:.0f}%")

print(f"Claude Code prompts parsed {len(turns)}, users {len(by_user)}")
report("all",res)
for f in ("opus","sonnet","haiku","fable"): report(f"  {f}",[r for r in res if r[0]==f])
report("  cache warm",[r for r in res if not r[1]]); report("  cache expired",[r for r in res if r[1]])
