'use strict';
const $=s=>document.querySelector(s);
const add=(where,tag,txt)=>{let n=document.createElement(tag);n.textContent=txt;where.appendChild(n);return n};
const stamp=n=>new Date(n*1000).toISOString().slice(0,16).replace('T',' ')+' UTC';
const row=(root,label,body)=>{let d=add(root,'div','');d.className='row';add(d,'strong',label);add(d,'span',body)};
function render(){const s=SG.sample($('#stage').value),m=SG.model(s,$('#role').value);
 const a=$('#status');a.replaceChildren();add(a,'small','ROUND STATUS · '+stamp(s.now));add(a,'h2',m.phase);row(a,'Bid registration',m.bid);row(a,'Opening',m.open);
 row(a,'Schedule (UTC)','Cutoff '+stamp(s.cutoff)+' · Opening '+stamp(s.openAt)+' · Expiry '+stamp(s.expiry));
 const l=$('#ledger');l.replaceChildren();row(l,'01 / Funding',SG.fmt(s.cap)+' prefunded in this example.');
 for(let i=0;i<2;i++)row(l,'0'+(i+2)+' / Supplier '+('AB'[i]),!s.registered[i]?'Not registered':s.opened[i]===null?'Registered · amount not shown':'Opened · '+SG.fmt(s.opened[i]));
 row(l,'04 / Outcome',m.advance!==null?'Paid '+SG.fmt(m.advance)+' to supplier '+('AB'[m.win])+'. Returned '+SG.fmt(m.returned)+' to the sponsor.':s.terminal==='refunded'?'Full refund: '+SG.fmt(m.returned)+' returned to the sponsor. No supplier paid.':m.both?'Both opened. Supplier '+('AB'[m.win])+' leads, but no payment has been made.':m.refund?'An opening is missing. Refund is available; no refund has been made.':'No payout or refund.');
 row(l,'05 / Provenance','Synthetic state for demonstrating the contract rules. No transaction or independent storage receipt is claimed.');
}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{for(const p of ['supplier','audit'])$('#'+p).hidden=p!==b.dataset.page;document.querySelectorAll('[data-page]').forEach(n=>n.removeAttribute('aria-current'));b.setAttribute('aria-current','page');});
$('#role').onchange=render;$('#stage').onchange=render;render();
