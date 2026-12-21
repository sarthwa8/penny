# Does the wording of a prompt help forecast what it costs?
# Same data and same per-user forecast as swechat.py, plus the prompt text
# (fetch.py keeps the first 2,000 characters of each prompt).
# A small model of the words (fit on half the users) predicts how far a prompt
# lands from that user's usual multiple; each user's past multiples are divided
# by the model's guess for those prompts, and the range for a new prompt is
# those leftover quantiles times the guess for its words. Scored on the other
# half of the users only. --export refits on everyone and writes
# src/forecast/wordModel.ts plus parity vectors for its test.
#   uv run --with duckdb --with numpy --with scipy --with scikit-learn python promptwords.py [--export]
import duckdb, math, re, statistics as st, random, sys
from collections import defaultdict
from datetime import datetime
import numpy as np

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
        input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens, prompt
 FROM 'data/swechat_tokens.parquet'
 WHERE agent='Claude Code' AND timestamp IS NOT NULL
 ORDER BY session_id, timestamp, turn_number, content_block_index""").fetchall()

def t(s):
    try: return datetime.fromisoformat(str(s).replace("Z","+00:00")).timestamp()
    except Exception: return None

turns=[]; seen=set(); cur=None; sess=None; last_ctx=0; last_ts=None
def close():
    if cur and cur["cost"]>0 and cur["model"] and cur["ctx"]>0: turns.append(cur)
for u,sid,role,conv,rid,model,ts,i,o,cw,cr,prompt in rows:
    if sid!=sess: close(); cur=None; sess=sid; last_ctx=0; last_ts=None
    tt=t(ts)
    if role=="user" and conv:
        close()
        gap=(tt-last_ts)/60 if (tt and last_ts) else None
        cur={"user":u,"ts":tt,"model":None,"ctx":last_ctx,"cold":gap is not None and gap>60,"cost":0.0,"first":last_ts is None,"text":prompt or ""}
    elif role=="assistant" and rid and (i or o or cw or cr):
        if rid in seen: continue
        seen.add(rid); r=rate(model)
        if not r: continue
        i,o,cw,cr=(x or 0 for x in (i,o,cw,cr))
        c=(i*r[0]+o*r[1]+cr*r[2]+cw*r[0]*2)/1e6
        last_ctx=i+cw+cr; last_ts=tt
        if cur is not None:
            cur["cost"]+=c
            if not cur["model"]: cur["model"]=model
close()

# ---- prompt features: cheap, deterministic, the same in TypeScript ----------
# ASCII-only patterns so JavaScript's regex engine matches exactly the same.
F=re.I|re.A
W=lambda *ws: re.compile(r"\b(?:"+"|".join(ws)+r")\b", F)
ACK=re.compile(r"^\s*(?:thanks?|thank you|thx|ok(?:ay)?|cool|great|nice|perfect|got it|lgtm|sounds good|hi|hello|hey)\b[\s.!]*$", F)
GO=re.compile(r"^\s*(?:yes|yep|yeah|y|sure|go|go ahead|continue|proceed|do it|keep going|carry on|next|please do|ok,? (?:go|do it|continue))\b[\s.!]*$", F)
QUESTION=re.compile(r"^\s*(?:what|why|how|where|when|which|who|is|are|does|do|can|could|should|would|explain)\b", F)
BUILD=W("implement","build","create","add","write","make","generate","scaffold","set ?up","migrate","port","convert","refactor","rewrite","redesign")
FIX=W("fix","debug","resolve","failing","fails","broken","error","bug","crash")
RUN=W("run","test","tests","build","deploy","lint","typecheck","compile")
SCOPE=W("all","every","everything","entire","whole","each","across","codebase","repo","project","end[- ]to[- ]end","comprehensive","thorough(?:ly)?","complete(?:ly)?")
SMALL=W("just","only","quick(?:ly)?","small","tiny","simple","typo","rename","one line")
READ=W("explain","summari[sz]e","review","look at","read","check","show me","tell me","list")
PATH=re.compile(r"(?:[\w.-]+/)+[\w.-]+|\b[\w-]+\.(?:ts|tsx|js|jsx|py|go|rs|java|rb|md|json|ya?ml|css|html|sql|sh|toml)\b", re.A)
STACK=re.compile(r"^[ \t]+at .+\(.+:\d+", re.M|re.A)
LIST=re.compile(r"^[ \t]*(?:\d+[.)]|[-*])[ \t]", re.M|re.A)
TOKEN=re.compile(r"[a-z][a-z0-9_']+")
MAXLEN=2000
FEATURES=["len","ack","go","question","build","fix","run","scope","small","read","paths","code","listy"]
def clip(s): return (s or "")[:MAXLEN]
def feats(s):
    s=clip(s)
    return [math.log10(1+len(s)),                    # length, in decades of characters
            1.0 if ACK.match(s) else 0.0,
            1.0 if GO.match(s) else 0.0,
            1.0 if (QUESTION.match(s) or s.rstrip().endswith("?")) else 0.0,
            1.0 if BUILD.search(s) else 0.0,
            1.0 if FIX.search(s) else 0.0,
            1.0 if RUN.search(s) else 0.0,
            1.0 if SCOPE.search(s) else 0.0,
            1.0 if SMALL.search(s) else 0.0,
            1.0 if READ.search(s) else 0.0,
            min(len(PATH.findall(s)),5)/5,
            1.0 if ("```" in s or "Traceback" in s or STACK.search(s)) else 0.0,
            1.0 if len(LIST.findall(s))>=3 else 0.0]
def terms(s):
    """lowercase words and adjacent word pairs, as scikit-learn's ngram_range=(1,2)"""
    t=TOKEN.findall(clip(s).lower())
    return set(t)|{a+" "+b for a,b in zip(t,t[1:])}

def quant(xs):
    s=sorted(xs); n=len(s)
    def qq(p):
        i=(n-1)*p; lo=int(i); hi=min(n-1,lo+1); return s[lo]+(s[hi]-s[lo])*(i-lo)
    return (qq(.1),qq(.5),qq(.9))

def predict(tn, hist, adj):
    """forecast() with each past multiple divided by its words' guess, the
    result times this prompt's guess; adj=None is today's forecast"""
    r=rate(tn["model"]); ctx=tn["ctx"]; cold=tn["cold"]
    price=ctx*r[2]/1e6; floor=price
    reload=ctx*r[0]*2/1e6-price if cold else 0
    def ms(model,c): return [m/(1 if adj is None else g) for (mo,cc,m,g) in hist if (model is None or mo==model) and cc==c]
    opts=[(ms(tn["model"],cold),0),(ms(tn["model"],False) if cold else [],reload),(ms(None,cold),0),(ms(None,False) if cold else [],reload)]
    pick=next(((m,e) for m,e in opts if len(m)>=20),None)
    if not pick: return None
    k=1 if adj is None else adj
    (p10,p50,p90),extra=quant(pick[0]),pick[1]
    at=lambda m: max(m*k*price+extra, floor)
    low=max(p10*k*price, floor) if extra>0 else at(p10)
    return low, at(p50), at(p90), floor

def rank(xs):
    o=sorted(range(len(xs)),key=lambda i: xs[i]); r=[0]*len(xs)
    for k,i in enumerate(o): r[i]=k
    return r
def spearman(a,b):
    ra,rb=rank(a),rank(b); n=len(a); m=(n-1)/2
    num=sum((x-m)*(y-m) for x,y in zip(ra,rb)); den=math.sqrt(sum((x-m)**2 for x in ra)*sum((y-m)**2 for y in rb))
    return num/den if den else 0

by_user=defaultdict(list)
for tn in turns:
    if not tn["first"] and tn["text"].strip(): by_user[tn["user"]].append(tn)
users=sorted(by_user,key=str); random.Random(7).shuffle(users)
train,test=users[:len(users)//2],users[len(users)//2:]

def samples(us):
    """(text, log(actual / today's typical)) for every prompt that gets a forecast"""
    out=[]
    for u in us:
        hist=[]
        for tn in sorted(by_user[u],key=lambda x:x["ts"] or 0):
            price=tn["ctx"]*rate(tn["model"])[2]/1e6
            if price<=0: continue
            p=predict(tn,hist,None)
            if p: out.append((tn["text"],math.log(tn["cost"]/p[1])))
            hist.append((tn["model"],tn["cold"],tn["cost"]/price,1.0))
    return out

N_TERMS=500; MIN_DF=20; ALPHA=10.0
def fit(rows):
    """ridge on [words present, L2-normalised] + the hand features; returns g(text)"""
    from collections import Counter
    df=Counter(); [df.update(terms(t)) for t,_ in rows]
    vocab=sorted([w for w,c in df.items() if c>=MIN_DF], key=lambda w:(-df[w],w))[:N_TERMS]
    idx={w:i for i,w in enumerate(vocab)}
    def row(t):
        hit=[idx[w] for w in terms(t) if w in idx]; v=np.zeros(len(vocab)+len(FEATURES))
        if hit: v[hit]=1/math.sqrt(len(hit))
        v[len(vocab):]=feats(t); return v
    X=np.array([row(t) for t,_ in rows]); Y=np.array([y for _,y in rows])
    mu=X.mean(0); ym=Y.mean()
    w=np.linalg.solve((X-mu).T@(X-mu)+ALPHA*np.eye(X.shape[1]),(X-mu).T@(Y-ym))
    b=ym-mu@w
    g=lambda t: math.exp(b+row(t)@w)
    return g,dict(intercept=b,terms={v:w[i] for i,v in enumerate(vocab)},features={f:w[len(vocab)+i] for i,f in enumerate(FEATURES)}),Y,np.array([math.log(g(t)) for t,_ in rows])

def score(us,g):
    res=[]
    for u in us:
        hist=[]
        for tn in sorted(by_user[u],key=lambda x:x["ts"] or 0):
            price=tn["ctx"]*rate(tn["model"])[2]/1e6
            if price<=0: continue
            gi=g(tn["text"]) if g else 1.0
            p=predict(tn,hist,gi if g else None)
            if p: res.append((tn["cost"],)+p+(tn["text"],))
            hist.append((tn["model"],tn["cold"],tn["cost"]/price,gi))
    return res
def report(name,rs):
    act=[r[0] for r in rs]
    cov=sum(r[1]<=r[0]<=r[3] for r in rs)/len(rs)
    over=sum(r[0]>r[3] for r in rs)/len(rs)
    miss=math.exp(st.median(abs(math.log(r[0]/r[2])) for r in rs))
    width=st.median(r[3]/r[1] for r in rs)
    print(f"  {name:24} prompts {len(rs):6}  in range {cov*100:3.0f}%  over {over*100:3.0f}%  typical miss ×{miss:.2f}  high÷low ×{width:.1f}  rank corr {spearman([r[2] for r in rs],act):.3f}")

EXAMPLES=["Hello, Claude","thanks!","continue","what does this function do?","fix the typo in README.md",
          "Execute everything","implement auth across the whole codebase, with tests, and run them",
          "refactor all the API handlers in src/api/ to use the new error type and update every test"]

if __name__=="__main__":
    tr=samples(train)
    g,model,Y,Yp=fit(tr)
    print(f"fit on {len(train)} users, {len(tr)} prompts; R² {1-((Y-Yp)**2).mean()/Y.var():.3f}")
    te=samples(test); Yt=np.array([y for _,y in te]); Pt=np.array([math.log(g(t)) for t,_ in te])
    print(f"held-out R² {1-((Yt-Pt)**2).mean()/Yt.var():.3f}")
    print(f"\nheld-out users: {len(test)}")
    base=score(test,None); words=score(test,g)
    report("today: your usual",base); report("with the prompt's words",words)
    print("\nwhat the words alone change (× on the typical cost):")
    for s in EXAMPLES: print(f"  ×{g(s):5.2f}  {s}")
    def kind(s):
        if ACK.match(s): return "thanks / hello"
        if GO.match(s): return "go on / yes"
        if len(s)<60: return "short"
        if len(s)>600: return "long"
        return "medium"
    print("\nby kind (held-out): actual ÷ today's typical, typical miss, in range")
    for k in ["thanks / hello","go on / yes","short","medium","long"]:
        b=[r for r in base if kind(r[5])==k]; w=[r for r in words if kind(r[5])==k]
        if len(b)<50: continue
        m=lambda rs: math.exp(st.median(abs(math.log(r[0]/r[2])) for r in rs)); c=lambda rs: sum(r[1]<=r[0]<=r[3] for r in rs)/len(rs)
        print(f"  {k:15} {len(b):6}  {st.median(r[0]/r[2] for r in b):5.2f}   miss ×{m(b):.2f} → ×{m(w):.2f}   in range {c(b)*100:3.0f}% → {c(w)*100:3.0f}%")

    if "--export" in sys.argv:
        import json, os
        g,model,_,_=fit(tr+te)
        root=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..")
        r=lambda x: float(f"{x:.5g}")
        ts=["// Generated by scripts/backtest-external/promptwords.py --export. Do not edit.",
            f"// Fit on SWE-chat: {len(tr)+len(te)} prompts from {len(users)} users. Held out, the range",
            "// was as honest (78% in p10–p90) and about 20% narrower than without the words.",
            "export const WORD_MODEL = "+json.dumps({"intercept":r(model["intercept"]),"features":{k:r(v) for k,v in model["features"].items()},"terms":{k:r(v) for k,v in model["terms"].items()}},separators=(",",":"))+" as const;",""]
        open(os.path.join(root,"src/forecast/wordModel.ts"),"w").write("\n".join(ts))
        # synthetic strings only: the repo never holds anyone's real prompts
        rng=random.Random(3); words=[w for w in model["terms"] if " " not in w]
        bits=["?","\n1. one\n2. two\n3. three\n","src/app/main.ts","```py\nx=1\n```","Traceback","  at f (a.js:1:2)","!!","   ","\n"]
        pick=[" ".join(rng.sample(words,rng.randint(1,12)))+rng.choice(["","",""]+bits) for _ in range(300)]
        pick=[(t.capitalize() if i%3==0 else t) for i,t in enumerate(pick)]+EXAMPLES+["","   ","ok","1. a\n2. b\n- c\n","see src/a.ts and lib/b/c.py","```js\nx\n```","  at foo (a.js:1:2)"]
        vec=[{"text":t,"factor":g(t),"feats":feats(t)} for t in pick]
        open(os.path.join(root,"tests/fixtures/wordModel.json"),"w").write(json.dumps(vec))
        print(f"\nwrote src/forecast/wordModel.ts ({len(model['terms'])} terms) and {len(vec)} parity vectors")
