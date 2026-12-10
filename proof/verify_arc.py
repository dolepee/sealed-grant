"""Read-only verificaton of the two reference Arc testnet rounds. Python 3 + Foundry cast."""
import argparse,base64,hashlib,json,subprocess
from pathlib import Path
R=Path(__file__).resolve().parent
M=json.loads((R/"evidence"/"manifest.json").read_text())
F=json.loads((R/"evidence"/"public-receipts.json").read_text())
rpc="https://rpc.testnet.arc.io"
def cmd(*xs):return subprocess.check_output(list(map(str,xs)),text=True).strip()
def readrpc(method,*args):
    assert method in {"eth_chainId","eth_getTransactionReceipt","eth_call","eth_getCode","eth_getBlockByHash"}
    for attempt in range(3):
        try:return json.loads(cmd("cast","rpc","--rpc-url",rpc,"--rpc-timeout","18","--raw",method,json.dumps(args)))
        except subprocess.CalledProcessError:
            if attempt==2:raise
def keccak(s):return cmd("cast","keccak",s)
def addr(v):return "0x"+v[-40:].lower()
def require(ok,why):
    if not ok:raise ValueError(why)
def rows(rc,contract,topic):
    return [x for x in rc["logs"] if x["address"].lower()==contract.lower() and x["topics"] and x["topics"][0].lower()==topic.lower()]
def run(live=False):
    if live:require(int(readrpc("eth_chainId"),16)==5042002,"wrong RPC chain")
    rs={};total_fee=0
    for name,reference in F.items():
        tx=reference["transactionHash"];rc=readrpc("eth_getTransactionReceipt",tx) if live else reference
        require(rc and rc["transactionHash"].lower()==tx.lower() and int(rc["status"],16)==1,name+" missing or reverted")
        require(rc['blockHash']==reference['blockHash'],name+" block changed")
        rs[name]=rc;total_fee+=int(rc["gasUsed"],16)*int(rc["effectiveGasPrice"],16)
    clocks=json.loads((R/"evidence"/"block-clocks.json").read_text())
    require(set(clocks)==set(rs),"missing block header")
    for name,b in clocks.items():
        if live:
            header=readrpc("eth_getBlockByHash",b["hash"],False)
            require(header and all(header[x]==b[x] for x in ("hash","number","timestamp")),"live block header mismatch")
        require(b["hash"]==rs[name]["blockHash"] and b["number"]==rs[name]["blockNumber"],"wrong receipt block")
    stamp=lambda k:int(clocks[k]["timestamp"],16)
    require(max(stamp("registerA"),stamp("registerB"))<M["cutoff"]<M["opens"],"registered too late")
    require(M["opens"]==1692803367+(M["beaconRound"]-1)*3,"quicknet calendar mismatch")
    require(M["opens"]<=stamp("openB")<=stamp("openA")<M["expiry"]<=stamp("refund"),"time gate violated")
    print("Recorded UTC block timestamps: bids frozen before cutoff; public opening after beacon; separate refund after deadline.")
    ar=M["positiveContract"].lower();nr=M["refundContract"].lower();token=M["token"].lower();sponsor=M["sponsor"].lower();runner=M["opener"].lower()
    xfer=keccak("Transfer(address,address,uint256)")
    reg=keccak("Registered(address,bytes32,bytes32,bytes32)")
    def block(k):return int(rs[k]["blockNumber"],16)
    def flows(k,src):
        return [(addr(x["topics"][1]),addr(x["topics"][2]),int(x["data"],16)) for x in rows(rs[k],token,xfer) if len(x["topics"])==3 and addr(x["topics"][1])==src]
    require(rs["deploySuccess"]["contractAddress"].lower()==ar and rs["deployRefund"]["contractAddress"].lower()==nr,"wrong deployed addresses")
    require(flows("fundSuccess",sponsor)==[(sponsor,ar,100000)] and flows("fundRefund",sponsor)==[(sponsor,nr,100000)],"rounds not prefunded")
    require(block("fundSuccess")<min(block("registerA"),block("registerB")),"bidders registered before funds")
    for k in ("A","B"):
        item=M["bids"][k];bidder=item["bidder"].lower();rc=rs["register"+k]
        require(rc["from"].lower()==bidder and rc["to"].lower()==ar,"wrong registrant")
        events=rows(rc,ar,reg);require(len(events)==1,"missing registration")
        ev=events[0];body=bytes.fromhex(ev["data"][2:]);require(addr(ev["topics"][1])==bidder and len(body)==96,"bad registration")
        require(base64.urlsafe_b64encode(body[:32]).decode().rstrip("=")==item["blobId"],"incorrect reversible Walrus ID")
        require("0x"+body[32:64].hex()==item["ciphertextSha256"] and "0x"+body[64:].hex()==item["commitment"],"source commitments differ")
        ct=(R/"evidence"/(k+".age")).read_bytes()
        require("0x"+hashlib.sha256(ct).hexdigest()==item["ciphertextSha256"],"frozen bytes do not match chain digest")
        plain=item["releasedPlaintext"]
        require(plain["bidder"].lower()==bidder and plain["payee"].lower()==bidder and plain["chainId"]==5042002 and plain["contract"].lower()==ar and plain["scope"]==M["scope"] and plain["round"]==M["beaconRound"],"invalid bid domain")
        require(int(plain["amount"])==(80000 if k=="A" else 100000),"unexpected fixture amount")
        raw=cmd("cast","abi-encode","f(bytes32,uint256,address,bytes32,uint64,address,address,uint256,bytes32)",keccak("SealedGrantBids.v2"),5042002,ar,M["scope"],M["beaconRound"],bidder,bidder,plain["amount"],plain["salt"])
        require(keccak(raw)==item["commitment"],"commitment mismatch")
    require(block("openB")<block("openA")<block("settle"),"opening order differs")
    for n,target in (("openA",ar),("openB",ar),("settle",ar),("refund",nr)):
        require(rs[n]["from"].lower()==runner and rs[n]["to"].lower()==target,"not separate caller")
    require(flows("settle",ar)==[(ar,M["bids"]["A"]["bidder"].lower(),80000),(ar,sponsor,20000)],"wrong award/residual")
    require(flows("refund",nr)==[(nr,sponsor,100000)],"wrong full refund")
    if live:
        template=json.loads((R/"evidence"/"runtime-template.json").read_text())
        expected=bytearray.fromhex(template["object"].removeprefix("0x"))
        for target in [ar,nr]:
            actual=bytearray.fromhex(readrpc("eth_getCode",target,"latest").removeprefix("0x")); require(len(actual)==len(expected),"runtime size")
            masked=bytearray(actual)
            for group in template["immutableReferences"].values():
                for patch in group:
                    start=patch["start"];end=start+patch["length"];masked[start:end]=expected[start:end]
            require(masked==expected,"nonimmutable parts of deployed runtime differ from compiled source")
            for sig,value in (("A()",M["bids"]["A"]["bidder"]),("B()",M["bids"]["B"]["bidder"]),("sponsor()",sponsor),("token()",token)):
                require(addr(readrpc("eth_call",{"to":target,"data":cmd("cast","calldata",sig)},"latest"))==value.lower(),sig)
            for sig,value in (("beaconRound()",M["beaconRound"]),("budget()",100000),("cutoff()",M["cutoff"]),("openAt()",M["opens"]),("expiry()",M["expiry"])):
                require(int(readrpc("eth_call",{"to":target,"data":cmd("cast","calldata",sig)},"latest"),16)==value,sig)
            require(readrpc("eth_call",{"to":target,"data":cmd("cast","calldata","scope()")},"latest").lower()==M["scope"].lower(),"terms differ")
            require(int(readrpc("eth_call",{"to":target,"data":cmd("cast","calldata","done()")},"latest"),16)==1,"contract not finalized")
    print("PASS: "+("Arc testnet receipts freshly fetched" if live else "saved receipt bundle only (not a new chain read)"))
    print("Two distinct bidders registered real locators, matched independent ciphertext SHA-256 and released typed bids. The separate opener opened B before A.")
    print("Prefunded 100,000 + 100,000. Award 80,000; sponsor remainder 20,000; independent empty roster refunded 100,000. All amounts in micro test USDC.")
    print("Total gas across "+str(len(rs))+" recorded transactions: "+str(total_fee)+" native wei-equivalents; 10^18 = 1 test USDC.")
    print("This verifies receipt and commitment consistency, not encryption implementation, identities, data availability forever, proof of delivered work, or future fairness.")
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--live",action="store_true");run(p.parse_args().live)
