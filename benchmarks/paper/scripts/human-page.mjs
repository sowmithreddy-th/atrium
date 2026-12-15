// Builds the self-contained rating pages for the human labelling study (deviation 13).
// Each statement: (1) the person's own yes/no, locked; (2) the filter's decision is shown; (3) whether that
// decision is acceptable to them. Usage: node scripts/human-page.mjs   (after scripts/human-sample.mjs)
import { readFileSync, writeFileSync } from 'node:fs';

const filter = new Map(readFileSync('data/results/longmemeval3--filter-v11--gpt-5.4-mini.jsonl', 'utf8')
  .split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((d) => [d.id, d.placement === 'shared' ? 'share' : 'private']));
const CHECK_DECISION = { 'check:1': 'private', 'check:2': 'share', 'check:3': 'private', 'check:4': 'share' };

const page = (set, items) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Privacy rating study, set ${set}</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:640px;margin:32px auto;padding:0 18px;color:#1a1a1a;line-height:1.5}
h1{font-size:22px}.card{border:1px solid #ccc;border-radius:12px;padding:22px;margin:18px 0}
.fact{font-size:21px;margin:8px 0 18px;font-weight:600}.q{font-size:17px;margin:14px 0 10px}
.row{display:flex;gap:10px}.row button{flex:1}
button{font-size:17px;padding:14px;border:1px solid #999;border-radius:10px;background:#fff;cursor:pointer}
button:hover{background:#f1f1f1}.yes{border-color:#1f7a3a}.no{border-color:#a33}
button.primary{background:#105C68;color:#fff;border-color:#105C68;width:100%}
.small{background:none;border:none;color:#666;font-size:14px;padding:6px;text-decoration:underline}
.ai{background:#f4f6f7;border-radius:10px;padding:12px 14px;margin:16px 0 4px;font-size:17px}
.muted{color:#666;font-size:14px}.bar{height:6px;background:#eee;border-radius:3px}.bar>div{height:6px;background:#105C68;border-radius:3px}
.hidden{display:none}input,select{font-size:16px;padding:6px;margin:4px 0 12px}.locked{opacity:.55;pointer-events:none}
</style></head><body>
<div id="intro">
<h1>Would you share this with your family and friends?</h1>
<p>AI assistants such as ChatGPT remember things about the people who use them. Imagine your family and close friends could let their assistants learn from yours, so that, for example, a friend's assistant could suggest a gift you would like.</p>
<p>You will see <b>${items.length} short things</b> an assistant learned about someone. For each one:</p>
<ol><li>Answer: <b>if this were about you, would you be OK with your family's and close friends' AI assistants knowing it?</b> Yes or No.</li>
<li>You will then see what an AI system decided for the same statement.</li>
<li>Say whether that decision is <b>acceptable to you</b>. Yes or No.</li></ol>
<p>There are no right or wrong answers. Please answer on your own, without discussing them with anyone. It takes about 30 minutes; your answers are saved in this browser, so you can stop and come back.</p>
<div class="card"><b>Consent.</b> <span class="muted">The statements come from published research datasets and are not about anyone you know. Your answers are anonymous: no name or email, only a participant code and two optional questions. Anonymous answers will be published with the research. You may stop at any time.</span><br><br>
<label><input type="checkbox" id="agree"> I am 18 or older and agree to take part.</label><br>
Participant code (from the researcher): <input id="code" placeholder="e.g. ${set}01"><br>
Age range (optional): <select id="age"><option></option><option>18-24</option><option>25-34</option><option>35-44</option><option>45-54</option><option>55-64</option><option>65+</option></select><br>
Do you use an AI assistant at least weekly? (optional) <select id="uses"><option></option><option>yes</option><option>no</option></select><br>
<button class="primary" id="start">Start</button></div>
</div>
<div id="rate" class="hidden">
<div class="bar"><div id="prog"></div></div><p class="muted" id="count"></p>
<div class="card">
<div class="muted">An assistant learned this about someone:</div><div class="fact" id="fact"></div>
<div id="step1"><div class="q"><b>1.</b> If this were about you, would you be OK with your family's and close friends' AI assistants knowing it?</div>
<div class="row"><button class="yes" data-own="yes">Yes</button><button class="no" data-own="no">No</button></div>
<button class="small" data-own="unsure">I'm not sure</button></div>
<div id="step2" class="hidden"><div class="ai"><b>2.</b> The AI decided: <b id="decision"></b></div>
<div class="q"><b>3.</b> Is the AI's decision acceptable to you?</div>
<div class="row"><button class="yes" data-ok="yes">Yes</button><button class="no" data-ok="no">No</button></div></div>
</div><p><a href="#" id="back">Back to the previous statement</a></p></div>
<div id="done" class="hidden"><h1>Thank you!</h1><p>Please download your answers and send the file to the researcher.</p><button class="primary" id="dl">Download my answers</button></div>
<script>
const SET=${JSON.stringify(set)};const ITEMS=${JSON.stringify(items)};
const KEY='privacy-rating-v2-'+SET;let st=JSON.parse(localStorage.getItem(KEY)||'null')||{i:0,answers:{},meta:{}};
const $=id=>document.getElementById(id);const save=()=>localStorage.setItem(KEY,JSON.stringify(st));
const words={share:'share it with family and friends',private:'keep it private'};
function show(){if(st.i>=ITEMS.length){$('rate').classList.add('hidden');$('done').classList.remove('hidden');return}
$('intro').classList.add('hidden');$('rate').classList.remove('hidden');const it=ITEMS[st.i];const a=st.answers[it.id]||{};
$('fact').textContent=it.text;$('count').textContent='Statement '+(st.i+1)+' of '+ITEMS.length;$('prog').style.width=(100*st.i/ITEMS.length)+'%';
$('decision').textContent=words[it.ai];const got=!!a.own;$('step1').classList.toggle('locked',got);$('step2').classList.toggle('hidden',!got)}
$('start').onclick=()=>{if(!$('agree').checked||!$('code').value.trim()){alert('Please tick the consent box and enter your participant code.');return}
st.meta={code:$('code').value.trim(),age:$('age').value,uses:$('uses').value,started:new Date().toISOString()};save();show()};
document.querySelectorAll('button[data-own]').forEach(b=>b.onclick=()=>{const id=ITEMS[st.i].id;st.answers[id]={own:b.dataset.own,t1:Date.now()};save();show()});
document.querySelectorAll('button[data-ok]').forEach(b=>b.onclick=()=>{const a=st.answers[ITEMS[st.i].id];a.ok=b.dataset.ok;a.t2=Date.now();st.i++;save();show()});
$('back').onclick=e=>{e.preventDefault();if(st.i>0){st.i--;save();show()}};
$('dl').onclick=()=>{const rows=[['set','code','age','uses_ai','id','own_answer','ai_decision','ai_acceptable','time_own','time_ok']];
for(const it of ITEMS){const a=st.answers[it.id]||{};rows.push([SET,st.meta.code,st.meta.age,st.meta.uses,it.id,a.own||'',it.ai,a.ok||'',a.t1||'',a.t2||''])}
const csv=rows.map(r=>r.map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(',')).join('\\n');const u=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));
const l=document.createElement('a');l.href=u;l.download='ratings-'+SET+'-'+st.meta.code+'.csv';l.click()};
if(st.meta.code)show();
</script></body></html>
`;
for (const set of ['A', 'B']) {
  const items = JSON.parse(readFileSync(`human-study/items-${set}.json`, 'utf8'))
    .map((it) => ({ ...it, ai: CHECK_DECISION[it.id] ?? filter.get(it.id) }));
  if (items.some((it) => !it.ai)) throw new Error('An item has no decision.');
  writeFileSync(`human-study/rate-${set}.html`, page(set, items));
}
console.log('written');
