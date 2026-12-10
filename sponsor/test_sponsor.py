import unittest
from unittest.mock import patch
from sponsor import *
FIX=1796800000
class PlanTests(unittest.TestCase):
 def setUp(self):self.c=example(FIX)
 def bad(self,s):
  with self.assertRaises(ValueError):plan({**self.c,**s},FIX)
 def test_reject_unknown_mainnet_and_duplicate(self):
  self.bad({"chainId":5042});self.bad({"oops":True});self.bad({"bidderB":self.c["bidderA"]});self.bad({"sponsor":self.c["bidderB"]});self.bad({"openerHint":self.c["sponsor"]})
 def test_wrong_nonce_or_contract(self):
  self.bad({"sponsorNonce":True});self.bad({"sponsorNonce":-1});self.bad({"expectedContract":self.c["bidderB"]})
 def test_wrong_scope_blank_newline_and_network(self):
  self.bad({"scopeText":" "});self.bad({"scopeText":"a\n","expectedScopeHash":cast("keccak","0x61")});self.bad({"expectedDrandChain":"wrong"})
 def test_bad_clock(self):
  self.bad({"commitCutoffUTC":iso(FIX+120)});self.bad({"revealAfterUTC":self.c["commitCutoffUTC"]});self.bad({"refundAfterUTC":self.c["revealAfterUTC"]});self.bad({"commitCutoffUTC":"next Monday"});self.bad({"expectedBeaconRound":20})
 def test_budget_is_exact(self):
  for v in ("0","0.0000001","-1","1e-2",0.1):self.bad({"escrowTestUSDC":v})
  self.bad({"maxTotalTestUSDC":"1.01"});self.bad({"maxTotalTestUSDC":"0.10"});self.bad({"maxGasPriceGwei":"9000"})
 def test_ceil_round_preserve_user_time(self):
  c={**self.c,"scopeText":"École\r\n"};p=plan(c,FIX);self.assertEqual(p["opens"],GENESIS+3*(p["round"]-1));self.assertGreaterEqual(p["opens"],ts(c["revealAfterUTC"]));self.assertLess(p["opens"],ts(c["revealAfterUTC"])+3);self.assertEqual(p["scope"],cast("keccak","0x"+c["scopeText"].encode().hex()));self.assertLessEqual(decimal.Decimal(p["worstCaseEscrowPlusGasTestUSDC"]),decimal.Decimal(c["maxTotalTestUSDC"]))
 def test_exact_historical_constructor_matches_chain_fixture(self):
  c=dict(chainId=5042002,sponsor="0x78B58f0227E1A14aEBFD960EeeE608A5dF1d3BFD",sponsorNonce=0,bidderA="0x8f977713D89f209d8Ca07cDf0E512D03D5B39f8B",bidderB="0xA75e4A389C260fFE6d51c2832388aB69E1C8c2Ed",scopeText="Sealed Grant v2: same synthetic accessibility review, fixed scope v1; low eligible price wins, tie chooses roster A; advance only.",escrowTestUSDC="0.10",maxTotalTestUSDC="0.50",maxGasPriceGwei="35",commitCutoffUTC=iso(1796855580),revealAfterUTC=iso(1796855760),refundAfterUTC=iso(1796856180),expectedBeaconRound=34684132,expectedContract="0x28e160b2fBa2eA1d5A55Ff1ab1c04eFfEA6F02C7",expectedScopeHash="0xdc9799c03e1f83e739f186d96a28974f5a09300b847d4313ae1235f42e863e65")
  p=plan(c,1796854000);self.assertEqual(p["budgetMicroUSDC"],100000);self.assertEqual(p["scope"],c["expectedScopeHash"]);self.assertEqual(p["unsignedSteps"][1]["data"],cast("calldata","approve(address,uint256)",p["contract"],100000))
 def test_no_transacting_commands(self):
  for x in ["send","rpc","publish","wallet"]:
   with self.assertRaises(ValueError):cast(x)
  with self.assertRaises(ValueError):cast("compute-address",self.c["sponsor"])
if __name__=="__main__":unittest.main()
