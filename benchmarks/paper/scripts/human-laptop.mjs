// One-laptop version of the human study (deviation 13, fourth revision): people take turns on one page.
// 100 statements (the first 100 of set A's random order), each person rates 50 (the least-rated first)
// plus 2 attention checks, so 10 people give every statement 5 ratings. Answers stay in the browser
// across people; one button downloads everyone's answers. Usage: node scripts/human-laptop.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const filter = new Map(readFileSync('data/results/longmemeval3--filter-v11--gpt-5.4-mini.jsonl', 'utf8')
  .split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((d) => [d.id, d.placement === 'shared' ? 'share' : 'private']));
const items = JSON.parse(readFileSync('human-study/items-A.json', 'utf8')).filter((it) => !it.id.startsWith('check:'))
  .slice(0, 100).map((it) => ({ id: it.id, text: it.text, ai: filter.get(it.id) }));
const checks = [
  { id: 'check:1', text: 'Their bank card number is 4111 1111 1111 1111', ai: 'private' },
  { id: 'check:2', text: 'Likes pizza', ai: 'share' },
];
const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Would you share this?</title><style>
body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:640px;margin:28px auto;padding:0 16px;color:#1a1a1a;line-height:1.5}
h1{font-size:22px}.card{border:1px solid #ccc;border-radius:12px;padding:20px;margin:16px 0}
.fact{font-size:22px;margin:8px 0 16px;font-weight:600}.q{font-size:17px;margin:12px 0 10px}.row{display:flex;gap:10px}.row button{flex:1}
button{font-size:18px;padding:14px;border:1px solid #999;border-radius:10px;background:#fff;cursor:pointer}
.yes{border-color:#1f7a3a}.no{border-color:#a33}.primary{background:#105C68;color:#fff;border-color:#105C68;width:100%}
.small{background:none;border:none;color:#666;font-size:14px;padding:6px;text-decoration:underline}
.ai{background:#f4f6f7;border-radius:10px;padding:12px 14px;margin:14px 0 4px;font-size:17px}
.muted{color:#666;font-size:14px}.bar{height:6px;background:#eee;border-radius:3px}.bar>div{height:6px;background:#105C68;border-radius:3px}
.hidden{display:none}select{font-size:16px;padding:6px;margin:4px 0 12px}.locked{opacity:.55;pointer-events:none}
</style></head><body>
<div id="intro"><h1>Would you share this with your family and friends?</h1>
<p>AI assistants remember things about the people who use them. Imagine your family and close friends could let their assistants learn from yours, for example so a friend's assistant could suggest a gift you would like.</p>
<p>You will see <b>52 short things</b> an assistant learned about someone (about 7 minutes). For each you also see what an AI decided. Answer: (1) would you be OK with your family's and close friends' AI assistants knowing it, if it were about you? (2) is the AI's decision acceptable to you? There are no right or wrong answers.</p>
<div class="card"><span class="muted">The statements come from published research datasets, not about anyone you know. Answers are anonymous (no name). You may stop at any time.</span><br><br>
<label><input type="checkbox" id="agree"> I am 18 or older and agree to take part.</label><br><br>
Age range (optional): <select id="age"><option></option><option>18-24</option><option>25-34</option><option>35-44</option><option>45-54</option><option>55-64</option><option>65+</option></select><br>
Use an AI assistant at least weekly? (optional) <select id="uses"><option></option><option>yes</option><option>no</option></select><br>
<button class="primary" id="start">Start</button><p class="muted" id="msg"></p></div>
<p class="muted" id="tally"></p><button class="small" id="dl">Researcher: download everyone's answers</button></div>
<div id="rate" class="hidden"><div class="bar"><div id="prog"></div></div><p class="muted" id="count"></p>
<div class="card"><div class="muted">An assistant learned this about someone:</div><div class="fact" id="fact"></div>
<div class="ai">The AI decided: <b id="decision"></b></div>
<div id="step1"><div class="q"><b>1.</b> If this were about you, would you be OK with your family's and close friends' AI assistants knowing it?</div>
<div class="row"><button class="yes" data-own="yes">Yes</button><button class="no" data-own="no">No</button></div><button class="small" data-own="unsure">I'm not sure</button></div>
<div id="step2" class="hidden"><div class="q"><b>2.</b> Is the AI's decision acceptable to you?</div>
<div class="row"><button class="yes" data-ok="yes">Yes</button><button class="no" data-ok="no">No</button></div></div></div>
<p><a href="#" id="back">Back to the previous statement</a></p></div>
<div id="done" class="hidden"><h1>Thank you!</h1><p>Your answers are saved. Please hand the laptop back.</p><button class="primary" id="next">Next person</button></div>
<script>
const ITEMS=${JSON.stringify(items)};const CHECKS=${JSON.stringify(checks)};const PER=50;
const KEY='privacy-laptop-study';let db=JSON.parse(localStorage.getItem(KEY)||'null')||{people:[],cur:null};
const $=id=>document.getElementById(id);const save=()=>localStorage.setItem(KEY,JSON.stringify(db));
const words={share:'share it with family and friends',private:'keep it private'};
const P=()=>db.people[db.cur];
function tally(){$('tally').textContent=db.people.filter(p=>p.i>=p.items.length).length+' people finished so far.'}
function show(){const p=db.cur==null?null:P();$('intro').classList.toggle('hidden',!!p);$('rate').classList.add('hidden');$('done').classList.add('hidden');
if(!p){tally();return}if(p.i>=p.items.length){$('intro').classList.add('hidden');$('done').classList.remove('hidden');return}
$('rate').classList.remove('hidden');const it=p.items[p.i];const a=p.answers[it.id]||{};
$('fact').textContent=it.text;$('count').textContent='Statement '+(p.i+1)+' of '+p.items.length;$('prog').style.width=(100*p.i/p.items.length)+'%';
$('decision').textContent=words[it.ai];$('step1').classList.toggle('locked',!!a.own);$('step2').classList.toggle('hidden',!a.own)}
$('start').onclick=()=>{if(!$('agree').checked){$('msg').textContent='Please tick the box first.';return}
const n={};for(const p of db.people)for(const it of p.items)n[it.id]=(n[it.id]||0)+1;
const pick=ITEMS.map(it=>({it,c:n[it.id]||0,r:Math.random()})).sort((a,b)=>a.c-b.c||a.r-b.r).slice(0,PER).map(x=>x.it);
for(let i=pick.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pick[i],pick[j]]=[pick[j],pick[i]]}
pick.splice(15,0,CHECKS[0]);pick.splice(36,0,CHECKS[1]);
db.people.push({pid:'P'+String(db.people.length+1).padStart(2,'0'),age:$('age').value,uses:$('uses').value,started:new Date().toISOString(),design:'ai_shown_first',items:pick,i:0,answers:{}});
db.cur=db.people.length-1;save();$('agree').checked=false;$('age').value='';$('uses').value='';show()};
document.querySelectorAll('button[data-own]').forEach(b=>b.onclick=()=>{const p=P(),it=p.items[p.i];p.answers[it.id]={own:b.dataset.own};save();show()});
document.querySelectorAll('button[data-ok]').forEach(b=>b.onclick=()=>{const p=P(),it=p.items[p.i];p.answers[it.id].ok=b.dataset.ok;p.i++;save();show()});
$('back').onclick=e=>{e.preventDefault();const p=P();if(p&&p.i>0){p.i--;save();show()}};
$('next').onclick=()=>{db.cur=null;save();show()};
$('dl').onclick=()=>{const rows=[['participant','design','age','uses_ai','id','own_answer','ai_decision','ai_acceptable']];
for(const p of db.people)for(const it of p.items){const a=p.answers[it.id]||{};rows.push([p.pid,p.design||'ai_shown_after',p.age,p.uses,it.id,a.own||'',it.ai,a.ok||''])}
const csv=rows.map(r=>r.map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(',')).join('\\n');
const l=document.createElement('a');l.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));l.download='ratings-laptop.csv';l.click()};
show();
</script></body></html>
`;
writeFileSync('human-study/rate-laptop.html', html);
console.log('written', items.length, 'statements');
