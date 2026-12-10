import hashlib,json,unittest
import round_status as s
from unittest.mock import patch
class ReadChecks(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
    cls.raw=json.dumps(s.sponsor.example(1800000000)).encode();cls.terms=json.loads(cls.raw)['scopeText'].encode();cls.anchor=hashlib.sha256(cls.raw).hexdigest();cls.p=s.packet(cls.raw,cls.terms,cls.anchor)
 def test_anchor_terms_duplicate(self):
    for b,t,a in [(self.raw,self.terms,"0"*64),(self.raw,self.terms+b'\n',self.anchor),(self.raw+b" ",self.terms,self.anchor)]:
        with self.assertRaises(ValueError):s.packet(b,t,a)
    with self.assertRaises(ValueError):s.unique([('a',1),('a',2)])
 def fixture(self,change=None):
    p=self.p;header={'number':'0x11','hash':'0x'+'aa'*32,'timestamp':hex(p['cutoff']-30)};calls=[];table={}
    for sig,addr,value in [('decimals()',p['token'],6),('funded()',p['contract'],1),('done()',p['contract'],0)]:
        table[(addr,s.sponsor.cast('calldata',sig))]='0x'+s.word(value)
    table[(p['token'],s.sponsor.cast('calldata','balanceOf(address)',p['contract']))]='0x'+s.word(p['budgetMicroUSDC'])
    for k in ('bidderA','bidderB'):table[(p['contract'],s.sponsor.cast('calldata','entries(address)',p[k]))]='0x'+s.word(0)*4
    def read(m,*args):
        calls.append((m,args))
        if m=='eth_chainId':return '0x1' if change=='chain' else hex(5042002)
        if m=='eth_getBlockByNumber':return {**header,'hash':'0x'+'bb'*32} if change=='reorg' and args[0]!='latest' else header
        if m=='eth_getCode':return '0x' if change=='missing' else s.expected_runtime(p if change!='wrongbudget' else {**p,'budgetMicroUSDC':42})
        if m=='eth_call':return table[(args[0]['to'],args[0]['data'])]
        raise AssertionError(m)
    return read,calls
 def test_all_calls_pinned_and_no_write(self):
    read,calls=self.fixture();out=s.inspect(self.p,read);self.assertTrue(out['funded']);self.assertIn('A, B',out['next']);self.assertTrue(all(args[-1]=='0x11' for m,args in calls if m in ('eth_call','eth_getCode')))
 def test_reject_wrong_handoff_runtime_chain_and_reorg(self):
    for case in ('chain','missing','wrongbudget','reorg'):
        with self.subTest(case=case),self.assertRaises(ValueError):s.inspect(self.p,self.fixture(case)[0])
 def test_lifecycle(self):
    p=self.p;empty={k:[0]*4 for k in 'AB'};reg={k:[1,1,1,0] for k in 'AB'};opened={k:[1]*4 for k in 'AB'}
    for now,f,d,x,text in [(p['cutoff']-1,0,0,empty,'not funded'),(p['cutoff'],0,0,empty,'cutoff passed'),(p['cutoff']-1,1,0,reg,'both registered'),(p['cutoff'],1,0,reg,'wait'),(p['opens'],1,0,empty,'without both'),(p['opens'],1,0,reg,'outstanding'),(p['expiry'],1,0,reg,'may refund'),(p['expiry'],1,0,opened,'both opened'),(p['expiry'],1,1,opened,'finalized')]:self.assertIn(text,s.stage(now,p,f,d,x))
