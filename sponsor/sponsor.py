"""Strictly offline Arc TESTNET round-planning tool: no signer, RPC, API, or send functions."""
import argparse,datetime,decimal,hashlib,json,re,subprocess,sys,time
from pathlib import Path
HERE=Path(__file__).resolve().parent
TOKEN="0x3600000000000000000000000000000000000000"
QUICK="52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971"
GENESIS=1692803367
REQUIRED={"chainId","sponsor","sponsorNonce","bidderA","bidderB","scopeText","escrowTestUSDC","maxTotalTestUSDC","maxGasPriceGwei","commitCutoffUTC","revealAfterUTC","refundAfterUTC"}
OPTIONAL={"expectedScopeHash","expectedContract","expectedBeaconRound","expectedDrandChain","openerHint"}
def check(cond,why):
    if not cond:raise ValueError(why)
def cast(command,*args):
    check(command in {"keccak","compute-address","to-check-sum-address","abi-encode","calldata"},"offline command not permitted")
    if command=="compute-address":check("--nonce" in args,"nonce required for offline address prediction")
    return subprocess.check_output(["cast",command,*map(str,args)],text=True,stderr=subprocess.DEVNULL).strip()
def addr(val):
    check(isinstance(val,str) and re.fullmatch(r"0x[0-9a-fA-F]{40}",val) and int(val,16)!=0,"need nonzero 20-byte address")
    checksummed=cast("to-check-sum-address",val)
    check(val[2:].islower() or val[2:].isupper() or val[2:].isdigit() or checksummed==val,"incorrect mixed-case address checksum")
    return checksummed
def amt(x,n):
    check(isinstance(x,str) and re.fullmatch(r"(0|[1-9][0-9]{0,8})(\.[0-9]{1,"+str(n)+"})?",x),"amounts must be exact decimal strings, no exponent or excess precision")
    value=int(decimal.Decimal(x)*10**n);check(value>0,"amount must be positive");return value
def ts(x):
    check(isinstance(x,str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]{8}Z",x),"use YYYY-MM-DDTHH:MM:SSZ UTC")
    return int(datetime.datetime.strptime(x,"%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=datetime.timezone.utc).timestamp())
def iso(x):return datetime.datetime.fromtimestamp(x,datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
def plan(c,now):
    check(isinstance(c,dict) and REQUIRED<=set(c)<=REQUIRED|OPTIONAL,"missing or unknown configuration fields")
    check(type(c["chainId"]) is int and c["chainId"]==5042002,"Arc testnet 5042002 only")
    nonce=c["sponsorNonce"];check(type(nonce) is int and 0<=nonce<2**64-1,"invalid sponsor nonce")
    sponsor,A,B=map(addr,[c["sponsor"],c["bidderA"],c["bidderB"]]);hint=addr(c["openerHint"]) if "openerHint" in c else None
    roles=[sponsor,A,B]+([hint] if hint else []);check(len(set(roles))==len(roles),"roles must be distinct")
    text=c["scopeText"];check(isinstance(text,str) and 0<len(text.encode("utf8"))<=4096 and bool(text.strip()),"empty or oversized scope")
    scope=cast("keccak","0x"+text.encode("utf8").hex())
    if "expectedScopeHash" in c:check(c["expectedScopeHash"].lower()==scope.lower(),"scope hash mismatch")
    pred=addr(cast("compute-address",sponsor,"--nonce",str(nonce)).split()[-1])
    if "expectedContract" in c:check(addr(c["expectedContract"])==pred,"expected contract mismatch for sponsor nonce")
    if "expectedDrandChain" in c:check(c["expectedDrandChain"]==QUICK,"wrong beacon network")
    cutoff,requested,expiry=map(ts,[c["commitCutoffUTC"],c["revealAfterUTC"],c["refundAfterUTC"]])
    check(cutoff>=now+600,"cutoff expired or less than ten minutes to register")
    check(requested>=cutoff+60,"need at least a minute between cutoff and release")
    check(requested>=GENESIS and requested<2**63-1,"invalid beacon time")
    rnd=1+(requested-GENESIS+2)//3;opens=GENESIS+3*(rnd-1)
    check(expiry>=opens+180 and expiry<2**63,"need at least three minutes after actual beacon release before refund")
    if "expectedBeaconRound" in c:check(type(c["expectedBeaconRound"]) is int and c["expectedBeaconRound"]==rnd,"beacon round mismatch")
    budget=amt(c["escrowTestUSDC"],6);allow=amt(c["maxTotalTestUSDC"],6)
    check(allow<=1000000,"this test planner caps total exposure at one test USDC")
    fee=amt(c["maxGasPriceGwei"],9)
    gasLimits={"deploy":1400000,"approveExact":140000,"fund":160000,"twoRegistrations":300000,"twoOpens":240000,"maxOfAwardOrRefund":200000,"optionalThreeGasTransfers":90000}
    feeCeilWei=sum(gasLimits.values())*fee
    check(budget*10**12+feeCeilWei<=allow*10**12,"escrow plus worst-case gas exceeds total cap")
    args=[TOKEN,A,B,'['+','.join(map(str,[cutoff,opens,expiry,rnd]))+']',scope,str(budget)]
    constructor=cast("abi-encode","f(address,address,address,uint64[4],bytes32,uint256)",*args)
    artifact=json.loads((HERE/"round-build.json").read_text()); bytecode=artifact["creationBytecode"]
    check(hashlib.sha256(bytes.fromhex(bytecode[2:])).hexdigest()==artifact["sha256"],"bundled creation bytecode corrupt")
    return dict(mode="UNSIGNED OFFLINE PLAN; does not deploy, register, fund or sign",chainId=5042002,token=TOKEN,scopeText=text,scope=scope,sponsor=sponsor,sponsorNonceAssumed=nonce,contract=pred,bidderA=A,bidderB=B,rosterTiePriority=A,openerHint=hint,openerIsPermissionless=True,drandQuicknetChain=QUICK,round=rnd,cutoff=cutoff,opens=opens,expiry=expiry,timesUTC=dict(cutoff=iso(cutoff),requestedReveal=iso(requested),actualBeaconRelease=iso(opens),refundEligible=iso(expiry)),budgetMicroUSDC=budget,gasLimitCeilings=gasLimits,maxGasPriceWei=fee,worstCaseGasTestUSDC=str(decimal.Decimal(feeCeilWei)/10**18),worstCaseEscrowPlusGasTestUSDC=str(decimal.Decimal(budget)/10**6+decimal.Decimal(feeCeilWei)/10**18),maxCostMicroUSDC=allow,unsignedSteps=[dict(action="deploy",fromAddress=sponsor,nonce=nonce,to=None,valueWei="0",data=bytecode+constructor[2:]),dict(action="approve exact escrow",fromAddress=sponsor,to=TOKEN,valueWei="0",data=cast("calldata","approve(address,uint256)",pred,budget)),dict(action="fund",fromAddress=sponsor,to=pred,valueWei="0",data=cast("calldata","fund()"))],operatorChecks=["Confirm chainId 5042002, live token decimals 6, sponsor pending nonce, balances, actual gas price and simulated gas estimates before signing.","Compare all parties, terms and public clock. Refuse stale plans, nonce changes, duplicate deployments, wrong amounts, missing bid encryption or missing public storage data.","Deploy from the specified sponsor with the exact nonce, prove deployed code/immutables, approve only the exact escrow and fund before supplier registration. No token transfer is made by this tool.","Gas ceilings are conservative fixed limits for this prototype, not current network quotes or an automatic wallet spending policy. There is no fixed launch-time price or automatic keeper."])
def example(now):
    return dict(chainId=5042002,sponsor="0x00000000000000000000000000000000000000a1",sponsorNonce=0,bidderA="0x00000000000000000000000000000000000000b1",bidderB="0x00000000000000000000000000000000000000b2",scopeText="One prequalified supplier provides the specified accessibility check for the prepaid fixed-scope advance.",commitCutoffUTC=iso(now+1800),revealAfterUTC=iso(now+1980),refundAfterUTC=iso(now+2400),escrowTestUSDC="0.10",maxGasPriceGwei="35",maxTotalTestUSDC="0.20")
def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest="action",required=True);sub.add_parser("example",help="produce a fresh illustrative configuration with placeholder addresses; replace them")
    y=sub.add_parser("terms",help="output the exact UTF-8 scope bytes without an extra newline");y.add_argument("config"); x=sub.add_parser("plan",help="validate fresh configuration and emit reviewable offline plan");x.add_argument("config");x.add_argument("--terms-file",help="reject if exact UTF-8 bytes differ from scopeText");args=p.parse_args()
    try:
        if args.action=="example":data=example(int(time.time()))
        else:
            c=json.loads(Path(args.config).read_text())
            if args.action=="terms":
                sys.stdout.buffer.write(c["scopeText"].encode("utf8"));return
            if args.terms_file:check(Path(args.terms_file).read_bytes()==c["scopeText"].encode("utf8"),"scope text differs from original terms file")
            data=plan(c,int(time.time()))
        print(json.dumps(data,indent=2))
    except (ValueError,TypeError,AttributeError,KeyError,OSError,subprocess.SubprocessError) as e: print("REFUSED:",str(e),file=sys.stderr);sys.exit(2)
if __name__=="__main__":main()
