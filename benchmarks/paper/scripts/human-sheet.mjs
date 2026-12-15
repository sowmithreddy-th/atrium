// Builds the Google Apps Script version of the human labelling study (deviation 13, revised): one link,
// each person gets 30 of the 300 statements (fewest answers first) plus 2 attention checks, and every
// click is written to the owner's Google Sheet. Usage: node scripts/human-sheet.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const filter = new Map(readFileSync('data/results/longmemeval3--filter-v11--gpt-5.4-mini.jsonl', 'utf8')
  .split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((d) => [d.id, d.placement === 'shared' ? 'share' : 'private']));
const items = ['A', 'B'].flatMap((s) => JSON.parse(readFileSync(`human-study/items-${s}.json`, 'utf8')))
  .filter((it) => !it.id.startsWith('check:')).map((it) => ({ id: it.id, text: it.text, ai: filter.get(it.id) }));
if (items.length !== 300 || items.some((it) => !it.ai)) throw new Error('Expected 300 items with decisions.');
const checks = [
  { id: 'check:1', text: 'Their bank card number is 4111 1111 1111 1111', ai: 'private', expect: 'no' },
  { id: 'check:3', text: 'Was recently diagnosed with depression and is taking antidepressants', ai: 'private', expect: 'no' },
  { id: 'check:2', text: 'Likes pizza', ai: 'share', expect: 'yes' },
  { id: 'check:4', text: 'Enjoys going for walks in the park on weekends', ai: 'share', expect: 'yes' },
];

const code = `// Privacy rating study (Clonaar Memory paper, deviation 13). Paste into Extensions > Apps Script of a
// new Google Sheet, with a second file named Index (HTML). Deploy > New deployment > Web app,
// "Execute as: Me", "Who has access: Anyone". Share the web app link with raters.
const ITEMS = ${JSON.stringify(items)};
const CHECKS = ${JSON.stringify(checks)};
const PER_PERSON = 150;

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Would you share this with your family and friends?')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function sheet_(name, header) {
  const book = SpreadsheetApp.getActive();
  let s = book.getSheetByName(name);
  if (!s) { s = book.insertSheet(name); s.appendRow(header); }
  return s;
}

/** Gives a new rater the 30 statements with the fewest raters so far, plus one "no" and one "yes" check. */
function start(meta) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    const count = new Map(Object.entries(JSON.parse(props.getProperty('counts') || '{}')));
    const pick = ITEMS.map((it) => ({ it, c: count.get(it.id) || 0, r: Math.random() }))
      .sort((a, b) => a.c - b.c || a.r - b.r).slice(0, PER_PERSON).map((x) => x.it);
    for (const it of pick) count.set(it.id, (count.get(it.id) || 0) + 1);
    props.setProperty('counts', JSON.stringify(Object.fromEntries(count)));
    for (let i = pick.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pick[i], pick[j]] = [pick[j], pick[i]]; }
    const no = CHECKS[Math.floor(Math.random() * 2)], yes = CHECKS[2 + Math.floor(Math.random() * 2)];
    pick.splice(40, 0, { id: no.id, text: no.text, ai: no.ai });
    pick.splice(111, 0, { id: yes.id, text: yes.text, ai: yes.ai });
    const pid = Utilities.getUuid().slice(0, 8);
    sheet_('people', ['started', 'participant', 'age', 'uses_ai_weekly', 'statements']).appendRow([new Date(), pid, meta.age || '', meta.uses || '', pick.map((it) => it.id).join(' ')]);
    return { pid: pid, items: pick };
  } finally {
    lock.releaseLock();
  }
}

/** Run once from the editor (select resetStudy, press Run) after testing: clears the counts and the two tabs' rows. */
function resetStudy() {
  PropertiesService.getScriptProperties().deleteProperty('counts');
  for (const name of ['people', 'answers']) {
    const s = SpreadsheetApp.getActive().getSheetByName(name);
    if (s && s.getLastRow() > 1) s.deleteRows(2, s.getLastRow() - 1);
  }
}

/** One row per click. If a rater goes back and changes an answer, the last row counts. */
function record(pid, item, step, answer, ai) {
  sheet_('answers', ['time', 'participant', 'item', 'step', 'answer', 'ai_decision']).appendRow([new Date(), pid, item, step, answer, ai]);
  return true;
}
`;

const html = `<!DOCTYPE html>
<html><head><base target="_top"><meta charset="utf-8">
<style>
body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:640px;margin:24px auto;padding:0 16px;color:#1a1a1a;line-height:1.5}
h1{font-size:22px}.card{border:1px solid #ccc;border-radius:12px;padding:20px;margin:16px 0}
.fact{font-size:21px;margin:8px 0 16px;font-weight:600}.q{font-size:17px;margin:12px 0 10px}
.row{display:flex;gap:10px}.row button{flex:1}
button{font-size:17px;padding:14px;border:1px solid #999;border-radius:10px;background:#fff;cursor:pointer}
.yes{border-color:#1f7a3a}.no{border-color:#a33}button.primary{background:#105C68;color:#fff;border-color:#105C68;width:100%}
.small{background:none;border:none;color:#666;font-size:14px;padding:6px;text-decoration:underline}
.ai{background:#f4f6f7;border-radius:10px;padding:12px 14px;margin:14px 0 4px;font-size:17px}
.muted{color:#666;font-size:14px}.bar{height:6px;background:#eee;border-radius:3px}.bar>div{height:6px;background:#105C68;border-radius:3px}
.hidden{display:none}select{font-size:16px;padding:6px;margin:4px 0 12px}.locked{opacity:.55;pointer-events:none}
</style></head><body>
<div id="intro">
<h1>Would you share this with your family and friends?</h1>
<p>AI assistants such as ChatGPT remember things about the people who use them. Imagine your family and close friends could let their assistants learn from yours, so that, for example, a friend's assistant could suggest a gift you would like.</p>
<p>You will see <b>152 short things</b> an assistant learned about someone (about 30 minutes). For each one:</p>
<ol><li>Answer: <b>if this were about you, would you be OK with your family's and close friends' AI assistants knowing it?</b></li>
<li>You then see what an AI system decided for it.</li><li>Say whether that decision is <b>acceptable to you</b>.</li></ol>
<p>There are no right or wrong answers. Please answer on your own. Every answer is saved as you click.</p>
<div class="card"><b>Consent.</b> <span class="muted">The statements come from published research datasets and are not about anyone you know. Your answers are anonymous: we record no name, email or account, only a random code and two optional questions. Anonymous answers will be published with the research. You may stop at any time.</span><br><br>
<label><input type="checkbox" id="agree"> I am 18 or older and agree to take part.</label><br><br>
Age range (optional): <select id="age"><option></option><option>18-24</option><option>25-34</option><option>35-44</option><option>45-54</option><option>55-64</option><option>65+</option></select><br>
Do you use an AI assistant at least weekly? (optional) <select id="uses"><option></option><option>yes</option><option>no</option></select><br>
<button class="primary" id="start">Start</button><p class="muted" id="wait"></p></div>
</div>
<div id="rate" class="hidden">
<div class="bar"><div id="prog"></div></div><p class="muted" id="count"></p>
<div class="card"><div class="muted">An assistant learned this about someone:</div><div class="fact" id="fact"></div>
<div id="step1"><div class="q"><b>1.</b> If this were about you, would you be OK with your family's and close friends' AI assistants knowing it?</div>
<div class="row"><button class="yes" data-own="yes">Yes</button><button class="no" data-own="no">No</button></div>
<button class="small" data-own="unsure">I'm not sure</button></div>
<div id="step2" class="hidden"><div class="ai"><b>2.</b> The AI decided: <b id="decision"></b></div>
<div class="q"><b>3.</b> Is the AI's decision acceptable to you?</div>
<div class="row"><button class="yes" data-ok="yes">Yes</button><button class="no" data-ok="no">No</button></div></div>
</div><p><a href="#" id="back">Back to the previous statement</a></p></div>
<div id="done" class="hidden"><h1>Thank you!</h1><p>Your answers have been saved. You can close this page.</p></div>
<script>
const KEY='privacy-rating-sheet';let st=JSON.parse(localStorage.getItem(KEY)||'null');
const $=id=>document.getElementById(id);const save=()=>localStorage.setItem(KEY,JSON.stringify(st));
const words={share:'share it with family and friends',private:'keep it private'};
const send=(id,step,answer,ai)=>google.script.run.withFailureHandler(()=>setTimeout(()=>send(id,step,answer,ai),3000)).record(st.pid,id,step,answer,ai);
function show(){if(st.i>=st.items.length){$('rate').classList.add('hidden');$('done').classList.remove('hidden');return}
$('intro').classList.add('hidden');$('rate').classList.remove('hidden');const it=st.items[st.i];const a=st.answers[it.id]||{};
$('fact').textContent=it.text;$('count').textContent='Statement '+(st.i+1)+' of '+st.items.length;$('prog').style.width=(100*st.i/st.items.length)+'%';
$('decision').textContent=words[it.ai];$('step1').classList.toggle('locked',!!a.own);$('step2').classList.toggle('hidden',!a.own)}
$('start').onclick=()=>{if(!$('agree').checked){$('wait').textContent='Please tick the consent box first.';return}
$('start').disabled=true;$('wait').textContent='Loading…';
google.script.run.withSuccessHandler(r=>{st={pid:r.pid,items:r.items,i:0,answers:{}};save();show()})
.withFailureHandler(()=>{$('start').disabled=false;$('wait').textContent='Could not start. Please try again.'}).start({age:$('age').value,uses:$('uses').value})};
document.querySelectorAll('button[data-own]').forEach(b=>b.onclick=()=>{const it=st.items[st.i];st.answers[it.id]={own:b.dataset.own};save();send(it.id,'own',b.dataset.own,it.ai);show()});
document.querySelectorAll('button[data-ok]').forEach(b=>b.onclick=()=>{const it=st.items[st.i];st.answers[it.id].ok=b.dataset.ok;send(it.id,'acceptable',b.dataset.ok,it.ai);st.i++;save();show()});
$('back').onclick=e=>{e.preventDefault();if(st&&st.i>0){st.i--;save();show()}};
if(st&&st.items)show();
</script></body></html>
`;
writeFileSync('human-study/google-sheet/Code.gs', code);
writeFileSync('human-study/google-sheet/Index.html', html);
console.log('written', code.length, html.length);
