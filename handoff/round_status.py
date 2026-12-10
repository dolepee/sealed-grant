"""Public read-only inspection of the exact Sealed Grant round named by an authenticated handoff."""
import argparse,datetime,hashlib,json,re,subprocess,sys,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"sponsor"))
import sponsor
RPC="https://rpc.testnet.arc.io"
def need(ok,msg):
    if not ok: raise ValueError(msg)
def unique(pairs):
    d={}
    for k,v in pairs:
        need(k not in d,"duplicate JSON field");d[k]=v
    return d
def packet(raw,terms,anchor):
    need(len(raw)<=32000 and re.fullmatch("[0-9a-fA-F]{64}",anchor) and hashlib.sha256(raw).hexdigest()==anchor.lower(),"round fingerprint mismatch")
    c=json.loads(raw.decode("utf8"),object_pairs_hook=unique);need(isinstance(c,dict) and isinstance(c.get("scopeText"),str) and c["scopeText"].encode("utf8")==terms,"original terms differ")
    # Re-derive the original parameters, not an authorization to deploy a stale plan.
    return sponsor.plan(c,sponsor.ts(c["commitCutoffUTC"])-600)
def word(n):return f"{n:064x}"
def expected_runtime(p):
    t=json.loads((ROOT/"proof/evidence/runtime-template.json").read_text());buf=bytearray.fromhex(t["object"][2:])
    fields={"25":"token","27":"sponsor","29":"bidderA","31":"bidderB","33":"cutoff","35":"opens","37":"expiry","39":"round","41":"scope","43":"budgetMicroUSDC"}
    need(set(fields)==set(t["immutableReferences"]),"unexpected template")
    for key,field in fields.items():
        value=p[field]; b=bytes.fromhex(word(int(value,16) if isinstance(value,str) else value))
        for patch in t["immutableReferences"][key]:
            i=patch["start"];need(patch["length"]==32,"bad template");buf[i:i+32]=b
    return "0x"+buf.hex()
def rpc(m,*p):
    need(m in {"eth_getBlockByNumber","eth_chainId","eth_call","eth_getCode"},"non-read method")
    req=urllib.request.Request(RPC,json.dumps({"jsonrpc":"2.0","id":1,"method":m,"params":p}).encode(),{"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=15) as r: res=json.load(r)
    need("result" in res and res["result"] is not None,"Arc RPC did not return requested public state");return res["result"]
def stage(now,p,f,d,entries):
    if d:return "finalized: inspect settlement receipts for transfer amounts; do not sign again"
    if not f:return "not funded: sponsor independently verifies deployment and funding before cutoff" if now<p["cutoff"] else "not funded and cutoff passed; do not register or fund"
    regs=[k for k,v in entries.items() if v[0]];op=[k for k,v in entries.items() if v[3]]
    if now<p["cutoff"]:return "wait for scheduled opening; both registered" if len(regs)==2 else "await bidder registration: "+", ".join(k for k in entries if k not in regs)
    if now<p["opens"]:return "registration closed; wait for the beacon opening time"
    if len(op)==2:return "both opened: permissionless finish may be submitted manually"
    if now>=p["expiry"]:return "expiry reached without both opened: permissionless finish may refund sponsor; no refund yet"
    if len(regs)<2:return "registration closed without both bids; await expiry for refund"
    return "opening window: independently retrieve registered ciphertext, verify and open outstanding bids: "+", ".join(k for k in entries if k not in op)
def inspect(p,read=rpc):
    need(int(read("eth_chainId"),16)==5042002,"wrong chain")
    h=read("eth_getBlockByNumber","latest",False);block=h["number"];now=int(h["timestamp"],16);target=p["contract"]
    need(re.fullmatch(r"0x[0-9a-fA-F]{64}",h["hash"]),"invalid block")
    def call(to,sig,*args,n=1):
        data=sponsor.cast("calldata",sig,*args); result=read("eth_call",{"to":to,"data":data},block)
        need(isinstance(result,str) and re.fullmatch("0x[0-9a-fA-F]{"+str(n*64)+"}",result),"malformed call "+sig)
        return [int(result[2+i*64:66+i*64],16) for i in range(n)]
    code=read("eth_getCode",target,block)
    need(code.lower()==expected_runtime(p),"no matching deployment: predicted address absent or runtime/immutable terms differ")
    need(call(p["token"],"decimals()")[0]==6,"unsupported token decimals")
    f=call(target,"funded()")[0];d=call(target,"done()")[0];need(f in (0,1) and d in (0,1) and not(d and not f),"invalid contract state")
    bal=call(p["token"],"balanceOf(address)",target)[0];need(not f or d or bal>=p["budgetMicroUSDC"],"escrow balance below agreed budget")
    entries={k:call(target,"entries(address)",p["bidder"+k],n=4) for k in ("A","B")}
    for row in entries.values():need((all(v!=0 for v in row[:3]) or not any(row)) and row[3]<=p["budgetMicroUSDC"],"inconsistent registered data")
    need(read("eth_getBlockByNumber",block,False)["hash"]==h["hash"],"chain reorganized; retry")
    return {"chain":5042002,"contract":target,"block":int(block,16),"blockHash":h["hash"],"observedUTC":sponsor.iso(now),"scopeKeccak":p["scope"],"escrowBalanceMicroUSDC":bal,"sponsor":p["sponsor"],"budgetMicroUSDC":p["budgetMicroUSDC"],"tiePriority":p["bidderA"],"timesUTC":p["timesUTC"],"quicknetRound":p["round"],"funded":bool(f),"done":bool(d),"A":dict(bidder=p["bidderA"],registered=bool(entries["A"][0]),opened=bool(entries["A"][3])),"B":dict(bidder=p["bidderB"],registered=bool(entries["B"][0]),opened=bool(entries["B"][3])),"next":stage(now,p,f,d,entries),"limit":"Public RPC observation, not a signature, storage retrieval, decryption, submitted transaction or identity check."}
def main():
    a=argparse.ArgumentParser(description=__doc__);a.add_argument("config");a.add_argument("terms");a.add_argument("--expect",required=True,help="SHA-256 of the round file obtained directly from the buyer through an independent trusted channel");a.add_argument("--offline",action="store_true");q=a.parse_args()
    try:
        p=packet(Path(q.config).read_bytes(),Path(q.terms).read_bytes(),q.expect)
        out=({"status":"LOCAL ONLY: nothing onchain verified","expectedContract":p["contract"],"scopeKeccak":p["scope"],"roster":[p["bidderA"],p["bidderB"]],"round":p["round"],"schedule":p["timesUTC"]} if q.offline else inspect(p))
        print(json.dumps(out,indent=2))
    except Exception as e: print("NOT VERIFIED:",str(e),file=sys.stderr);sys.exit(2)
if __name__=="__main__":main()
