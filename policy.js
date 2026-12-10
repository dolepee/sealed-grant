(function(root){
'use strict';
const t=Date.parse('2027-01-19T09:00:00Z')/1000;
const base={cutoff:t+3600,openAt:t+7200,expiry:t+10800,cap:100000000,funded:true};
const stages={
 'registration':{now:t+300,registered:[false,true],opened:[null,null]},
 'sealed':{now:t+5000,registered:[true,true],opened:[null,null]},
 'opening':{now:t+7500,registered:[true,true],opened:[45000000,null]},
 'ready':{now:t+7600,registered:[true,true],opened:[45000000,60000000]},
 'settled':{now:t+7700,registered:[true,true],opened:[45000000,60000000],terminal:'paid'},
 'missed':{now:t+10800,registered:[true,true],opened:[45000000,null]},
 'refunded':{now:t+10900,registered:[true,true],opened:[45000000,null],terminal:'refunded'}};
const sample=k=>structuredClone({...base,...stages[k]});
const fmt=n=>Number.isSafeInteger(n)&&n>=0?new Intl.NumberFormat('en-US',{maximumFractionDigits:6}).format(n/1e6)+' USDC':'Not available';
function model(s,role){
 const positive=x=>Number.isSafeInteger(x)&&x>0;
 const valid= s && [s.now,s.cutoff,s.openAt,s.expiry,s.cap].every(positive)&&s.cutoff<s.openAt&&s.openAt<s.expiry&&
 typeof s.funded==='boolean' && Array.isArray(s.registered)&&s.registered.length===2&&s.registered.every(x=>typeof x==='boolean')&&
 Array.isArray(s.opened)&&s.opened.length===2&&s.opened.every((n,i)=>n===null||(s.registered[i]&&positive(n)&&n<=s.cap&&s.now>=s.openAt&&s.funded))&&
 (s.funded||s.registered.every(x=>!x))&&(!s.terminal||['paid','refunded'].includes(s.terminal));
 if(!valid)throw Error('Incomplete or contradictory round evidence');
 const both=s.opened.every(x=>x!==null),i=role==='A'?0:role==='B'?1:-1;
 const refund=s.funded&&!both&&s.now>=s.expiry;
 if((s.terminal==='paid'&&!both)||(s.terminal==='refunded'&&!refund))throw Error('Terminal outcome conflicts with the evidence');
 const win=both?(s.opened[0]<=s.opened[1]?0:1):-1;
 const phase=s.terminal==='paid'?'Advance paid':s.terminal==='refunded'?'Sponsor refunded':!s.funded?'Not funded':s.now<s.cutoff?'Registration window':s.now<s.openAt?'Sealed waiting period':both?'Settlement available':refund?'Refund available':'Opening window';
 const bid=!s.funded?'Unavailable until funded':s.now>=s.cutoff?'Closed at cutoff':i<0?'Restricted to supplier A or B':s.registered[i]?'Already registered; no replacement':'Can register one sealed bid';
 const open=s.terminal?'Round complete':!s.funded?'Unavailable until funded':s.now<s.openAt?'Not yet available':s.now>=s.expiry?'Opening window closed':s.registered.some((v,i)=>v&&s.opened[i]===null)?'Anyone with the matching opening can submit it':'No registered bid left to open';
 return {phase,bid,open,win,both,refund,advance:s.terminal==='paid'?s.opened[win]:null,returned:s.terminal==='paid'?s.cap-s.opened[win]:s.terminal==='refunded'?s.cap:null};
}
root.SG={sample,model,fmt};if(typeof module!=='undefined')module.exports=root.SG;
})(globalThis);
