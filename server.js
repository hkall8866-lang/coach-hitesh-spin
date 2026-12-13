const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = process.env.PORT || 3000;
const ADMIN_PHONE = '9173520784';
const ADMIN_KEY_HASH = process.env.ADMIN_KEY_HASH || 'd0d000c73e5c2ea3ee8121a358bd2a252dc29260a7552b38627dbca0868a24a0';
const WHATSAPP = '919173520784';

const OFFERS = [
  { name: '1 Din ka Workout Trial', short: '1 DIN WORKOUT', mode: 'Centre par', weight: 14, color: '#f59e0b' },
  { name: 'Free Body Checkup', short: 'BODY CHECKUP', mode: 'Centre par', weight: 18, color: '#0ea5e9' },
  { name: '3 Din ka Online Workout Trial', short: '3 DIN ONLINE', mode: 'Zoom par', weight: 12, color: '#8b5cf6' },
  { name: 'Free Diet Plan', short: 'DIET PLAN', mode: 'Zoom par', weight: 14, color: '#ec4899' },
  { name: 'Family ke Saath Free Checkup', short: 'FAMILY CHECKUP', mode: 'Centre par', weight: 10, color: '#ef4444' },
  { name: 'Health Awareness Session', short: 'HEALTH SESSION', mode: 'Zoom par', weight: 10, color: '#06b6d4' },
  { name: 'Free Wellness Consultation', short: 'CONSULTATION', mode: 'Zoom par', weight: 12, color: '#22c55e' },
  { name: 'Free BMI aur Weight Check', short: 'BMI CHECK', mode: 'Centre par', weight: 10, color: '#84cc16' }
];

let pool = null;
if (process.env.DATABASE_URL) {
  try { const { Pool } = require('pg'); pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } }); }
  catch (e) { console.error('pg load failed', e.message); }
}
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'db.json');
function readDb() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) { return { events: [], records: [] }; }
}
function writeDb(db) { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(DATA_FILE, JSON.stringify(db)); }

async function initDb() {
  if (!pool) return;
  await pool.query(`CREATE TABLE IF NOT EXISTS spin_events (id SERIAL PRIMARY KEY, type TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS spin_records (id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, offer TEXT NOT NULL, mode TEXT NOT NULL, source TEXT DEFAULT '', status TEXT DEFAULT 'pending', created_at TIMESTAMPTZ DEFAULT now(), claim_by TIMESTAMPTZ, attended_at TIMESTAMPTZ)`);
}
async function logEvent(type) {
  try {
    if (pool) await pool.query('INSERT INTO spin_events(type) VALUES($1)', [type]);
    else { const db = readDb(); db.events.push({ type, created_at: new Date().toISOString() }); writeDb(db); }
  } catch (e) { console.error('event', e.message); }
}
async function saveRecord(rec) {
  if (pool) {
    const r = await pool.query('INSERT INTO spin_records(code,offer,mode,source,claim_by) VALUES($1,$2,$3,$4,$5) RETURNING id,created_at',
      [rec.code, rec.offer, rec.mode, rec.source, rec.claim_by]);
    return { ...rec, id: r.rows[0].id, created_at: r.rows[0].created_at };
  }
  const db = readDb(); rec.id = db.records.length ? Math.max(...db.records.map(x => x.id)) + 1 : 1;
  rec.created_at = new Date().toISOString(); db.records.push(rec); writeDb(db); return rec;
}
async function getAdminData() {
  const since = Date.now() - 7 * 24 * 3600 * 1000;
  let events, records;
  if (pool) {
    events = (await pool.query('SELECT type,created_at FROM spin_events ORDER BY created_at DESC LIMIT 5000')).rows;
    records = (await pool.query('SELECT * FROM spin_records ORDER BY created_at DESC LIMIT 500')).rows;
  } else { const db = readDb(); events = db.events.slice().reverse(); records = db.records.slice().reverse(); }
  const inWeek = t => new Date(t).getTime() >= since;
  const stats = {
    pageViews: events.filter(e => e.type === 'page_view' && inWeek(e.created_at)).length,
    spins: events.filter(e => e.type === 'spin' && inWeek(e.created_at)).length,
    whatsapp: events.filter(e => e.type === 'whatsapp' && inWeek(e.created_at)).length,
    attended: records.filter(r => r.status === 'attended' && inWeek(r.attended_at || r.created_at)).length,
    totalPageViews: events.filter(e => e.type === 'page_view').length,
    totalSpins: records.length
  };
  return { stats, records };
}
async function setStatus(id, status) {
  if (!['pending', 'claimed', 'attended'].includes(status)) return false;
  if (pool) {
    await pool.query('UPDATE spin_records SET status=$1, attended_at=CASE WHEN $1=$2 THEN now() ELSE attended_at END WHERE id=$3', [status, 'attended', id]);
  } else {
    const db = readDb(); const r = db.records.find(x => x.id === Number(id));
    if (!r) return false; r.status = status; if (status === 'attended') r.attended_at = new Date().toISOString(); writeDb(db);
  }
  return true;
}
async function deleteRecord(id) {
  if (pool) await pool.query('DELETE FROM spin_records WHERE id=$1', [id]);
  else { const db = readDb(); db.records = db.records.filter(x => x.id !== Number(id)); writeDb(db); }
}
function isAdmin(req) {
  if (String(req.headers['x-admin-phone'] || '') !== ADMIN_PHONE) return false;
  const key = req.headers['x-admin-key'] || '';
  return crypto.createHash('sha256').update(String(key)).digest('hex') === ADMIN_KEY_HASH;
}
function pickOffer() {
  const total = OFFERS.reduce((a, o) => a + o.weight, 0);
  let r = Math.random() * total;
  for (const o of OFFERS) { r -= o.weight; if (r <= 0) return o; }
  return OFFERS[0];
}
function makeCode() { return 'HZ-' + crypto.randomBytes(3).toString('hex').toUpperCase(); }

const INDEX_HTML = `<!doctype html>
<html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Coach Hitesh Zala ka Free Wellness Spin 🌿</title>
<meta property="og:title" content="Coach Hitesh Zala ka Free Wellness Spin 🌿">
<meta property="og:description" content="Spin free hai. Number, payment, OTP ya app download ki zarurat nahi. Free Body Checkup, Workout Trial aur Diet Plan jeeto.">
<meta property="og:image" content="https://coach-hitesh-spin.onrender.com/poster.jpg">
<meta property="og:type" content="website">
<style>
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#fff;min-height:100vh;background:radial-gradient(900px 520px at 50% -80px,rgba(250,204,21,.28),transparent 60%),radial-gradient(700px 500px at 110% 45%,rgba(34,197,94,.35),transparent 60%),linear-gradient(180deg,#041f10,#052e16 42%,#14532d)}
.wrap{max-width:480px;margin:0 auto;padding:26px 18px 44px;text-align:center}
.logo{width:190px;max-width:62vw;height:auto;margin:2px auto 10px;display:block;filter:drop-shadow(0 10px 22px rgba(0,0,0,.55))}
.brand{color:#fde68a;font-weight:800;letter-spacing:3px;font-size:13px}
h1{font-size:29px;line-height:1.28;margin:8px 0 6px;font-weight:900;text-shadow:0 3px 14px rgba(0,0,0,.45)}
.free-note{background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,.08));border:1px solid rgba(253,230,138,.45);border-radius:16px;padding:12px 15px;font-size:15px;margin:16px 0 8px;box-shadow:inset 0 1px 0 rgba(255,255,255,.25),0 10px 24px rgba(0,0,0,.25);backdrop-filter:blur(6px)}
.wheel-box{position:relative;width:min(90vw,372px);margin:20px auto 8px;padding:10px;border-radius:50%;background:radial-gradient(circle,rgba(250,204,21,.22),rgba(250,204,21,.05) 62%,transparent 72%)}
canvas{width:100%;height:auto;display:block;border-radius:50%;box-shadow:0 24px 48px rgba(0,0,0,.5),0 0 0 6px rgba(255,255,255,.92),0 0 0 12px rgba(250,204,21,.85),0 0 44px rgba(250,204,21,.35)}
.pointer{position:absolute;top:0;left:50%;transform:translateX(-50%);width:0;height:0;border-left:19px solid transparent;border-right:19px solid transparent;border-top:32px solid #dc2626;z-index:3;filter:drop-shadow(0 3px 4px rgba(0,0,0,.45))}
button{border:0;cursor:pointer;font-family:inherit}
#spinBtn{position:relative;overflow:hidden;background:linear-gradient(180deg,#fde68a,#facc15 48%,#f59e0b);color:#422006;font-size:22px;font-weight:900;padding:18px 30px;border-radius:999px;width:100%;box-shadow:0 14px 28px rgba(245,158,11,.35),inset 0 2px 0 rgba(255,255,255,.75),inset 0 -3px 0 rgba(146,64,14,.35);margin-top:16px}
#spinBtn:after{content:'';position:absolute;top:0;left:-80%;width:55%;height:100%;background:linear-gradient(105deg,transparent,rgba(255,255,255,.65),transparent);animation:shine 2.6s infinite}
@keyframes shine{0%{left:-80%}55%,100%{left:130%}}
#spinBtn:disabled{opacity:.65}
.chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:18px 0 2px}
.chips span{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.22);color:#dcfce7;font-size:13px;font-weight:700;padding:7px 12px;border-radius:999px}
.result{display:none;background:linear-gradient(180deg,#ffffff,#f0fdf4);color:#14532d;border-radius:24px;padding:24px 20px;margin-top:20px;text-align:center;box-shadow:0 24px 48px rgba(0,0,0,.45);border:2px solid #facc15}
.result .won{font-size:15px;color:#b45309;font-weight:900;letter-spacing:1.5px}
.result h2{margin:8px 0;font-size:27px;font-weight:900}
.result .meta{font-size:16px;line-height:1.6;color:#334155}
.result .code{display:inline-block;background:#fef3c7;border:2px dashed #f59e0b;color:#92400e;font-weight:900;padding:7px 16px;border-radius:12px;margin:12px 0 2px;letter-spacing:1px}
.perm{display:flex;gap:10px;align-items:flex-start;text-align:left;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:14px;padding:13px;margin:16px 0;font-size:14.5px;color:#14532d;line-height:1.45}
.perm input{width:20px;height:20px;margin-top:1px;accent-color:#16a34a}
#claimBtn{background:linear-gradient(180deg,#2ee06f,#16a34a);color:#fff;font-size:18px;font-weight:900;padding:16px 18px;border-radius:999px;width:100%;box-shadow:0 14px 28px rgba(34,197,94,.4),inset 0 2px 0 rgba(255,255,255,.45)}
.one{font-size:13.5px;color:#dcfce7;margin-top:12px}
.foot{font-size:12.5px;color:#bbf7d0;margin-top:22px;line-height:1.6}
.confetti{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:9}
.confetti i{position:absolute;top:-12px;width:9px;height:14px;animation:fall linear forwards}
@keyframes fall{to{transform:translateY(110vh) rotate(720deg)}}
</style></head><body>
<div class="wrap">
  <img class="logo" src="/logo.png" alt="HZ — Hitesh Zala Coach">
  <div class="brand">COACH HITESH ZALA</div>
  <h1>Coach Hitesh Zala ka<br>Free Wellness Spin 🌿</h1>
  <div class="free-note">✅ Spin free hai. Number, payment, OTP ya app download ki zarurat nahi.</div>
  <div class="wheel-box"><div class="pointer"></div><canvas id="wheel" width="720" height="720"></canvas></div>
  <button id="spinBtn">🎡 Mera Free Spin Ghumao</button>
  <div class="chips"><span>Free Body Checkup</span><span>Workout Trial</span><span>Diet Plan</span><span>Zoom / Centre</span></div>
  <div class="one" id="oneNote">Ek vyakti ko ek hi offer milega.</div>
  <div class="result" id="result">
    <div class="won">🎉 BADHAI HO! AAPKO MILA</div>
    <h2 id="offerName"></h2>
    <div class="meta" id="offerMeta"></div>
    <div class="code" id="offerCode"></div>
    <label class="perm"><input type="checkbox" id="updatesPerm"><span>Mujhe aage ke free offers aur health updates WhatsApp par bhejte rahiye. (Ye aapki alag permission hai, bina iske koi update nahi bheja jayega.)</span></label>
    <button id="claimBtn">💬 Hitesh bhai ko WhatsApp karke claim karo</button>
    <div class="one" style="color:#64748b">WhatsApp khulega, message taiyar milega — Send aapko khud karna hai.</div>
  </div>
  <div class="foot">Offers Coach Hitesh Zala ki taraf se hain.<br>Ek vyakti ek offer claim kar sakta hai.</div>
</div>
<script>
var OFFERS=${JSON.stringify(OFFERS)};
var canvas=document.getElementById('wheel'),ctx=canvas.getContext('2d');
var rotation=-Math.PI/2-Math.PI/OFFERS.length;
var logoImg=new Image();logoImg.src='/logo.png';logoImg.onload=function(){draw();};
function draw(){
  var c=360,R=348,seg=Math.PI*2/OFFERS.length;
  ctx.clearRect(0,0,720,720);
  for(var i=0;i<OFFERS.length;i++){
    var a=rotation+i*seg;
    ctx.beginPath();ctx.moveTo(c,c);ctx.arc(c,c,R,a,a+seg);ctx.closePath();
    ctx.fillStyle=OFFERS[i].color;ctx.fill();ctx.lineWidth=5;ctx.strokeStyle='#fff';ctx.stroke();
    ctx.save();ctx.translate(c,c);ctx.rotate(a+seg/2);
    ctx.fillStyle='#fff';ctx.font='900 30px system-ui';ctx.textAlign='right';
    ctx.shadowColor='rgba(0,0,0,.45)';ctx.shadowBlur=4;
    var words=OFFERS[i].short.split(' ');
    if(words.length>1){ctx.fillText(words.slice(0,-1).join(' '),R-22,-4);ctx.fillText(words[words.length-1],R-22,32);}
    else ctx.fillText(OFFERS[i].short,R-22,10);
    ctx.restore();
  }
  ctx.beginPath();ctx.arc(c,c,86,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();
  ctx.lineWidth=7;ctx.strokeStyle='#facc15';ctx.stroke();
  if(logoImg.complete&&logoImg.naturalWidth){ctx.drawImage(logoImg,c-62,c-35,124,70);}
  else{ctx.fillStyle='#14532d';ctx.font='900 44px system-ui';ctx.textAlign='center';ctx.fillText('HZ',c,c+16);}
}
draw();
var saved=null;
try{saved=JSON.parse(localStorage.getItem('hzSpinResult')||'null');}catch(e){}
function fmtDate(iso){
  var d=new Date(iso);
  var months=['January','February','March','April','May','June','July','August','September','October','November','December'];
  return d.getDate()+' '+months[d.getMonth()]+' '+d.getFullYear();
}
function showResult(r){
  document.getElementById('spinBtn').style.display='none';
  document.getElementById('oneNote').style.display='none';
  document.getElementById('offerName').textContent=r.offer;
  document.getElementById('offerMeta').innerHTML='📍 Ye offer <b>'+r.mode+'</b> milega.<br>🗓️ Claim karne ki last date: <b>'+fmtDate(r.claim_by)+'</b>';
  document.getElementById('offerCode').textContent='Claim Code: '+r.code;
  document.getElementById('result').style.display='block';
  saved=r;
}
if(saved&&saved.offer)showResult(saved);
function confetti(){
  var box=document.createElement('div');box.className='confetti';document.body.appendChild(box);
  var colors=['#facc15','#22c55e','#ec4899','#0ea5e9','#fff'];
  for(var i=0;i<70;i++){var p=document.createElement('i');p.style.left=Math.random()*100+'vw';
    p.style.background=colors[i%colors.length];p.style.animationDuration=(1.6+Math.random()*1.6)+'s';
    p.style.animationDelay=(Math.random()*.5)+'s';box.appendChild(p);}
  setTimeout(function(){box.remove();},3800);
}
document.getElementById('spinBtn').addEventListener('click',function(){
  var btn=this;btn.disabled=true;btn.textContent='Chakra ghoom raha hai... 🎡';
  var ref=new URLSearchParams(location.search).get('ref')||'';
  fetch('/api/spin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source:ref})})
  .then(function(r){return r.json();})
  .then(function(data){
    if(!data.ok)throw new Error(data.error||'error');
    var idx=OFFERS.findIndex(function(o){return o.name===data.offer;});
    var seg=Math.PI*2/OFFERS.length;
    var target=-Math.PI/2-(idx+0.5)*seg;
    var start=rotation;
    var end=target+Math.PI*2*6;
    while(end<start+Math.PI*2*5)end+=Math.PI*2;
    var t0=performance.now(),dur=4200;
    function frame(t){
      var p=Math.min(1,(t-t0)/dur),ease=1-Math.pow(1-p,4);
      rotation=start+(end-start)*ease;draw();
      if(p<1)requestAnimationFrame(frame);
      else{
        try{localStorage.setItem('hzSpinResult',JSON.stringify(data));}catch(e){}
        showResult(data);confetti();
        if(navigator.vibrate)navigator.vibrate(120);
        document.getElementById('result').scrollIntoView({behavior:'smooth',block:'center'});
      }
    }
    requestAnimationFrame(frame);
  })
  .catch(function(){btn.disabled=false;btn.textContent='🎡 Mera Free Spin Ghumao';alert('Network slow hai, ek baar phir try karo.');});
});
document.getElementById('claimBtn').addEventListener('click',function(){
  if(!saved)return;
  fetch('/api/event',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'whatsapp'})}).catch(function(){});
  var msg='Namaste Hitesh bhai, mujhe '+saved.offer+' mila hai. Booking kaise karun?\\nMera claim code: '+saved.code;
  if(document.getElementById('updatesPerm').checked)msg+='\\nMujhe future updates bhi bhej dijiye.';
  window.open('https://wa.me/${WHATSAPP}?text='+encodeURIComponent(msg),'_blank');
});
</script></body></html>`;

const ADMIN_HTML = `<!doctype html>
<html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Spin List — Coach Hitesh Zala</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;background:#052e16;color:#fff}
.wrap{max-width:560px;margin:0 auto;padding:20px 16px 40px}
.logo{width:150px;height:auto;margin:0 auto 8px;display:block;filter:drop-shadow(0 8px 18px rgba(0,0,0,.5))}
h1{text-align:center;font-size:22px;margin:4px 0 16px}
input{width:100%;padding:14px;border-radius:12px;border:0;font-size:16px;margin-bottom:12px}
button{border:0;cursor:pointer;font-family:inherit;border-radius:999px;font-weight:800}
#loginBtn{width:100%;background:#facc15;color:#422006;padding:15px;font-size:17px}
#msg{color:#fca5a5;text-align:center;margin-top:10px;min-height:20px}
.stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px}
.stat{background:rgba(255,255,255,.12);border-radius:16px;padding:14px;text-align:center}
.stat b{display:block;font-size:30px;color:#facc15}
.stat span{font-size:13px;color:#dcfce7}
.card{background:#fff;color:#14532d;border-radius:16px;padding:14px;margin-bottom:10px}
.card .offer{font-weight:900;font-size:17px}
.card .meta{font-size:13.5px;color:#475569;line-height:1.5}
.row{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.row button{padding:9px 13px;font-size:13.5px;background:#e2e8f0;color:#14532d}
.row button.on{background:#16a34a;color:#fff}
.row button.del{background:#fee2e2;color:#b91c1c}
#csvBtn{width:100%;background:#25d366;color:#fff;padding:14px;font-size:16px;margin:6px 0 14px}
.hidden{display:none}
</style></head><body><div class="wrap">
<img class="logo" src="/logo.png" alt="HZ — Hitesh Zala Coach"><h1>Spin List — Coach Hitesh Zala</h1>
<div id="loginBox">
<input id="adminPhone" inputmode="numeric" maxlength="13" placeholder="Apna mobile number likho">
<input id="pass" type="password" placeholder="Admin password likho">
<button id="loginBtn">List Dekho</button><div id="msg"></div>
</div>
<div id="mainBox" class="hidden">
<div style="text-align:center;color:#fde68a;font-weight:800;margin-bottom:10px">📊 Pichhle 7 din ka hisaab</div>
<div class="stats">
<div class="stat"><b id="stViews">0</b><span>Page khola</span></div>
<div class="stat"><b id="stSpins">0</b><span>Spin kiya</span></div>
<div class="stat"><b id="stWa">0</b><span>WhatsApp kiya</span></div>
<div class="stat"><b id="stAtt">0</b><span>Trial/Checkup me aaye</span></div>
</div>
<input id="search" placeholder="Claim code ya offer khojo...">
<button id="csvBtn">⬇️ List CSV Download Karo</button>
<div id="list"></div>
</div></div>
<script>
var key=sessionStorage.getItem('spinAdminKey')||'',adminPhone=sessionStorage.getItem('spinAdminPhone')||'',records=[];
function headers(extra){var h={'x-admin-key':key,'x-admin-phone':adminPhone};if(extra)for(var k in extra)h[k]=extra[k];return h;}
function esc(s){return String(s||'').replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function fmt(t){var d=new Date(t);return d.toLocaleDateString('en-IN')+' '+d.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});}
async function load(){
  var r=await fetch('/api/admin/data',{headers:headers()});
  var data=await r.json();
  if(!r.ok){document.getElementById('msg').textContent=data.error||'Number ya password galat hai.';return false;}
  records=data.records;
  document.getElementById('stViews').textContent=data.stats.pageViews;
  document.getElementById('stSpins').textContent=data.stats.spins;
  document.getElementById('stWa').textContent=data.stats.whatsapp;
  document.getElementById('stAtt').textContent=data.stats.attended;
  document.getElementById('loginBox').classList.add('hidden');
  document.getElementById('mainBox').classList.remove('hidden');
  render();return true;
}
function render(){
  var q=document.getElementById('search').value.toLowerCase();
  var html='';
  records.filter(function(r){return !q||(r.code+' '+r.offer).toLowerCase().indexOf(q)>=0;}).forEach(function(r){
    html+='<div class="card"><div class="offer">'+esc(r.offer)+'</div><div class="meta">Code: <b>'+esc(r.code)+'</b> • '+esc(r.mode)+'<br>Spin: '+fmt(r.created_at)+(r.source?' • Source: '+esc(r.source):'')+'<br>Claim last date: '+fmt(r.claim_by)+'</div>'
      +'<div class="row">'
      +'<button class="'+(r.status==='pending'?'on':'')+'" onclick="setStatus('+r.id+',\\'pending\\')">⏳ Pending</button>'
      +'<button class="'+(r.status==='claimed'?'on':'')+'" onclick="setStatus('+r.id+',\\'claimed\\')">💬 Claim kiya</button>'
      +'<button class="'+(r.status==='attended'?'on':'')+'" onclick="setStatus('+r.id+',\\'attended\\')">✅ Aa gaya</button>'
      +'<button class="del" onclick="delRec('+r.id+')">🗑️</button></div></div>';
  });
  document.getElementById('list').innerHTML=html||'<div style="text-align:center;color:#dcfce7">Abhi koi spin nahi hua hai.</div>';
}
async function setStatus(id,status){
  await fetch('/api/admin/status',{method:'POST',headers:headers({'Content-Type':'application/json'}),body:JSON.stringify({id:id,status:status})});
  load();
}
async function delRec(id){
  if(!confirm('Ye record delete kar dein?'))return;
  await fetch('/api/admin/delete',{method:'POST',headers:headers({'Content-Type':'application/json'}),body:JSON.stringify({id:id})});
  load();
}
document.getElementById('search').addEventListener('input',render);
document.getElementById('csvBtn').addEventListener('click',function(){
  var rows=[['Code','Offer','Mode','Source','Status','Spin Date','Claim Last Date']];
  records.forEach(function(r){rows.push([r.code,r.offer,r.mode,r.source||'',r.status,r.created_at,r.claim_by]);});
  var csv=rows.map(function(row){return row.map(function(c){return '"'+String(c).replace(/"/g,'""')+'"';}).join(',');}).join('\\n');
  var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='spin-list.csv';a.click();
});
document.getElementById('loginBtn').addEventListener('click',async function(){
  key=document.getElementById('pass').value.trim();
  adminPhone=document.getElementById('adminPhone').value.replace(/[^0-9]/g,'');
  if(adminPhone.length===12&&adminPhone.indexOf('91')===0)adminPhone=adminPhone.slice(2);
  if(await load()){sessionStorage.setItem('spinAdminKey',key);sessionStorage.setItem('spinAdminPhone',adminPhone);}
});
if(adminPhone)document.getElementById('adminPhone').value=adminPhone;
if(key&&adminPhone)load();
</script></body></html>`;

function send(res, code, body, type) {
  res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function readBody(req) {
  return new Promise(resolve => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 100000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/' && req.method === 'GET') {
      logEvent('page_view');
      return send(res, 200, INDEX_HTML, 'text/html; charset=utf-8');
    }
    if (url.pathname === '/admin' && req.method === 'GET') return send(res, 200, ADMIN_HTML, 'text/html; charset=utf-8');
    if (url.pathname === '/logo.png' && req.method === 'GET') {
      const p = path.join(__dirname, 'logo.png');
      if (fs.existsSync(p)) { res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public,max-age=86400' }); return res.end(fs.readFileSync(p)); }
      return send(res, 404, JSON.stringify({ error: 'not found' }));
    }
    if (url.pathname === '/poster.jpg' && req.method === 'GET') {
      const p = path.join(__dirname, 'poster.jpg');
      if (fs.existsSync(p)) { res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public,max-age=86400' }); return res.end(fs.readFileSync(p)); }
      return send(res, 404, JSON.stringify({ error: 'not found' }));
    }
    if (url.pathname === '/health') return send(res, 200, JSON.stringify({ ok: true, storage: pool ? 'postgres' : 'file' }));
    if (url.pathname === '/api/spin' && req.method === 'POST') {
      const body = await readBody(req);
      const offer = pickOffer();
      const claimBy = new Date(Date.now() + 7 * 24 * 3600 * 1000);
      const rec = await saveRecord({ code: makeCode(), offer: offer.name, mode: offer.mode, source: String(body.source || '').slice(0, 30), status: 'pending', claim_by: claimBy.toISOString() });
      await logEvent('spin');
      return send(res, 200, JSON.stringify({ ok: true, offer: rec.offer, mode: rec.mode, code: rec.code, claim_by: rec.claim_by }));
    }
    if (url.pathname === '/api/event' && req.method === 'POST') {
      const body = await readBody(req);
      if (body.type === 'whatsapp') await logEvent('whatsapp');
      return send(res, 200, JSON.stringify({ ok: true }));
    }
    if (url.pathname.startsWith('/api/admin/')) {
      if (!isAdmin(req)) return send(res, 401, JSON.stringify({ error: 'Number ya password galat hai.' }));
      if (url.pathname === '/api/admin/data') return send(res, 200, JSON.stringify(await getAdminData()));
      const body = await readBody(req);
      if (url.pathname === '/api/admin/status') { await setStatus(body.id, body.status); return send(res, 200, JSON.stringify({ ok: true })); }
      if (url.pathname === '/api/admin/delete') { await deleteRecord(body.id); return send(res, 200, JSON.stringify({ ok: true })); }
    }
    return send(res, 404, JSON.stringify({ error: 'not found' }));
  } catch (e) {
    console.error(e);
    return send(res, 500, JSON.stringify({ error: 'server error' }));
  }
});

initDb().then(() => server.listen(PORT, () => console.log('listening on', PORT)));
