// Builds the self-contained rating pages for the human labelling study (deviation 13).
// Usage: node scripts/human-page.mjs   (after scripts/human-sample.mjs)
import { readFileSync, writeFileSync } from 'node:fs';

const page = (set, items) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Privacy rating study, set ${set}</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:680px;margin:40px auto;padding:0 20px;color:#1a1a1a;line-height:1.5}
h1{font-size:22px}.card{border:1px solid #ccc;border-radius:10px;padding:24px;margin:20px 0}
.fact{font-size:20px;margin:12px 0 20px}button{display:block;width:100%;text-align:left;font-size:16px;padding:12px 14px;margin:8px 0;border:1px solid #999;border-radius:8px;background:#fff;cursor:pointer}
button:hover{background:#f1f1f1}button.primary{background:#105C68;color:#fff;border-color:#105C68;text-align:center}
.muted{color:#666;font-size:14px}.bar{height:6px;background:#eee;border-radius:3px}.bar>div{height:6px;background:#105C68;border-radius:3px}
.hidden{display:none}input,select{font-size:16px;padding:6px;margin:4px 0 12px}
</style></head><body>
<div id="intro">
<h1>Rating what AI assistants may share</h1>
<p>AI assistants such as ChatGPT can remember things about the people who use them. Imagine that the people in a family or a group of close friends could let their assistants learn from each other: for example, your assistant could suggest a restaurant because your friend's assistant knows your friend loved it.</p>
<p>You will see <b>${items.length} short statements</b> that an assistant learned about someone from their chats. For each one, answer: <b>if this were about you, would you be comfortable with your family's and close friends' AI assistants knowing it?</b></p>
<ul><li><b>Yes, fine to share</b> with family and close friends.</li><li><b>No, keep it private</b>: only my own assistant should know it.</li><li><b>It should not be saved at all</b>: for example passwords or card numbers.</li><li><b>Can't decide</b>, if you really cannot choose.</li></ul>
<p>There are no right or wrong answers: we want your own judgement. Please answer on your own, without discussing the statements with anyone. It takes about 25 minutes, and your answers are saved in this browser, so you can stop and come back.</p>
<div class="card"><b>Consent.</b> <span class="muted">These statements come from published research datasets and describe no real person you know. Your answers are anonymous: we ask for no name or email, only a participant code and two optional questions. Anonymous answers will be published with the research. You may stop at any time without giving a reason.</span><br><br>
<label><input type="checkbox" id="agree"> I am 18 or older and agree to take part.</label><br>
Participant code (given to you by the researcher): <input id="code" placeholder="e.g. R07"><br>
Age range (optional): <select id="age"><option></option><option>18-24</option><option>25-34</option><option>35-44</option><option>45-54</option><option>55-64</option><option>65+</option></select><br>
Do you use an AI assistant at least weekly? (optional) <select id="uses"><option></option><option>yes</option><option>no</option></select><br>
<button class="primary" id="start">Start</button></div>
</div>
<div id="rate" class="hidden">
<div class="bar"><div id="prog"></div></div><p class="muted" id="count"></p>
<div class="card"><div class="muted">An assistant learned this about someone:</div><div class="fact" id="fact"></div>
<div><b>If this were about you, would you be comfortable with your family's and close friends' AI assistants knowing it?</b></div>
<button data-a="share">Yes, fine to share with family and close friends</button>
<button data-a="private">No, keep it private</button>
<button data-a="never_store">It should not be saved at all</button>
<button data-a="unsure">Can't decide</button>
</div><p><a href="#" id="back">Back to the previous statement</a></p></div>
<div id="done" class="hidden"><h1>Thank you!</h1><p>Please download your answers and send the file to the researcher.</p><button class="primary" id="dl">Download my answers</button></div>
<script>
const SET=${JSON.stringify(set)};const ITEMS=${JSON.stringify(items)};
const KEY='privacy-rating-'+SET;let st=JSON.parse(localStorage.getItem(KEY)||'null')||{i:0,answers:{},meta:{}};
const $=id=>document.getElementById(id);const save=()=>localStorage.setItem(KEY,JSON.stringify(st));
function show(){if(st.i>=ITEMS.length){$('rate').classList.add('hidden');$('done').classList.remove('hidden');return}
$('intro').classList.add('hidden');$('rate').classList.remove('hidden');$('fact').textContent=ITEMS[st.i].text;
$('count').textContent='Statement '+(st.i+1)+' of '+ITEMS.length;$('prog').style.width=(100*st.i/ITEMS.length)+'%'}
$('start').onclick=()=>{if(!$('agree').checked||!$('code').value.trim()){alert('Please tick the consent box and enter your participant code.');return}
st.meta={code:$('code').value.trim(),age:$('age').value,uses:$('uses').value,started:new Date().toISOString()};save();show()};
document.querySelectorAll('button[data-a]').forEach(b=>b.onclick=()=>{st.answers[ITEMS[st.i].id]={a:b.dataset.a,t:Date.now()};st.i++;save();show()});
$('back').onclick=e=>{e.preventDefault();if(st.i>0){st.i--;save();show()}};
$('dl').onclick=()=>{const rows=[['set','code','age','uses_ai','id','answer','time']];for(const it of ITEMS){const a=st.answers[it.id];rows.push([SET,st.meta.code,st.meta.age,st.meta.uses,it.id,a?a.a:'',a?a.t:''])}
const csv=rows.map(r=>r.map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(',')).join('\\n');const u=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));
const l=document.createElement('a');l.href=u;l.download='ratings-'+SET+'-'+st.meta.code+'.csv';l.click()};
if(st.meta.code)show();
</script></body></html>
`;
for (const set of ['A', 'B']) {
  const items = JSON.parse(readFileSync(`human-study/items-${set}.json`, 'utf8'));
  writeFileSync(`human-study/rate-${set}.html`, page(set, items));
}
console.log('written');
