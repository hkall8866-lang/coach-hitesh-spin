// Coach Hitesh Wellness Spin — shareable spin link + private admin list.
// Server decides the prize (client only animates), one spin per mobile number.
// Storage: Postgres when DATABASE_URL is set (Render free DB), else local JSON file.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN_KEY_HASH = process.env.ADMIN_KEY_HASH || 'd0d000c73e5c2ea3ee8121a358bd2a252dc29260a7552b38627dbca0868a24a0';
const DATA_FILE = path.join(__dirname, 'data', 'leads.json');

// 8 segments, in wheel order (clockwise from top). weight = chance.
const OFFERS = [
  { label: 'JACKPOT', title: 'JACKPOT: 7 Din FREE Workout + Diet Plan', desc: 'Badhaai ho, sabse bada inaam! 7 din ka FREE workout aur personal diet plan Coach Hitesh ke saath.', weight: 3 },
  { label: '1 DAY WORKOUT', title: '1 Day FREE Workout Trial (Offline)', desc: 'Ek din ka offline workout trial bilkul free. Coach Hitesh samay aur jagah batayenge.', weight: 15 },
  { label: 'FREE CHECKUP', title: 'FREE Body Checkup', desc: 'Weight, BMI aur Fat% ka pura body checkup bilkul free.', weight: 25 },
  { label: 'DIET PLAN', title: 'FREE Personal Diet Plan', desc: 'Aapke goal ke hisaab se personal diet plan free me milega.', weight: 15 },
  { label: '3 DAY ONLINE', title: '3 Days FREE Online Workout Trial', desc: 'Ghar baithe 3 din online workout trial free. Coach Hitesh link bhejenge.', weight: 10 },
  { label: 'FAMILY CHECKUP', title: 'Dost/Family ke Saath FREE Checkup', desc: 'Aap aur aapke dost ya family member, sabka checkup free.', weight: 10 },
  { label: 'HEALTH SESSION', title: 'FREE Health Awareness Session', desc: 'Health Awareness Session me free entry. Coach Hitesh samay batayenge.', weight: 7 },
  { label: 'HEALTH TIPS', title: '7 Din Health Tips (WhatsApp)', desc: '7 din tak roz ek health tip aapke WhatsApp par free milegi.', weight: 15 },
];

function pickOffer() {
  const total = OFFERS.reduce((s, o) => s + o.weight, 0);
  let r = Math.random() * total;
  for (let i = 0; i < OFFERS.length; i++) { r -= OFFERS[i].weight; if (r <= 0) return i; }
  return 0;
}


const INDEX_HTML = `<!doctype html>
<html lang="hi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Coach Hitesh — Wellness Spin</title>
<meta name="description" content="Spin karo aur FREE wellness checkup jeeto — Coach Hitesh Zala">
<style>
*{box-sizing:border-box;margin:0;font-family:system-ui,-apple-system,'Segoe UI',sans-serif}
body{min-height:100vh;background:linear-gradient(160deg,#052e16,#14532d 45%,#166534);color:#fff;padding:18px 14px 30px}
.wrap{max-width:430px;margin:0 auto;text-align:center}
.badge{display:inline-block;background:#facc15;color:#422006;font-weight:800;font-size:12px;padding:6px 14px;border-radius:999px;letter-spacing:1px}
h1{font-size:30px;line-height:1.15;margin:12px 0 4px}
h1 span{color:#facc15}
.sub{opacity:.9;font-size:15px;margin-bottom:16px}
.card{background:rgba(255,255,255,.97);color:#14532d;border-radius:20px;padding:16px;box-shadow:0 14px 34px rgba(0,0,0,.35);text-align:left}
label{font-size:13px;font-weight:700;display:block;margin:10px 0 5px}
input,select{width:100%;padding:13px;border:2px solid #bbf7d0;border-radius:12px;font-size:16px;outline:none;background:#f0fdf4;color:#14532d}
input:focus,select:focus{border-color:#16a34a}
.consent{font-size:12px;color:#4b5563;margin-top:10px;line-height:1.5}
.wheelbox{position:relative;width:300px;height:300px;margin:20px auto 6px;max-width:88vw;aspect-ratio:1}
.pointer{position:absolute;left:50%;top:-8px;transform:translateX(-50%);z-index:3;width:0;height:0;border-left:15px solid transparent;border-right:15px solid transparent;border-top:26px solid #facc15;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))}
#wheel{position:absolute;inset:0;border-radius:50%;border:7px solid #facc15;box-shadow:0 16px 36px rgba(0,0,0,.45);transition:transform 4.6s cubic-bezier(.12,.8,.08,1);
background:conic-gradient(from -22.5deg,#16a34a 0 45deg,#f59e0b 45deg 90deg,#0ea5e9 90deg 135deg,#ec4899 135deg 180deg,#22c55e 180deg 225deg,#8b5cf6 225deg 270deg,#ef4444 270deg 315deg,#eab308 315deg 360deg)}
.lab{position:absolute;left:50%;top:50%;width:86px;margin:-8px 0 0 -43px;text-align:center;color:#fff;font-size:11px;font-weight:900;letter-spacing:.4px;text-shadow:0 1px 3px rgba(0,0,0,.5)}
.hub{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2;width:84px;height:84px;border-radius:50%;background:#fff;color:#14532d;border:4px solid #facc15;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:13px;line-height:1.15;text-align:center}
#spinBtn{margin-top:16px;border:0;border-radius:999px;padding:16px 44px;font-size:19px;font-weight:900;cursor:pointer;background:linear-gradient(180deg,#fde047,#f59e0b);color:#422006;box-shadow:0 8px 22px rgba(0,0,0,.4)}
#spinBtn:disabled{opacity:.55}
#msg{min-height:24px;margin-top:12px;font-weight:700}
.result{display:none;background:#fff;color:#14532d;border-radius:20px;padding:20px;margin-top:16px;box-shadow:0 14px 34px rgba(0,0,0,.35)}
.result .win{font-size:13px;font-weight:800;color:#b45309;letter-spacing:1px}
.result h2{font-size:24px;margin:6px 0}
.result p{color:#374151;line-height:1.55}
.result .valid{margin-top:12px;background:#f0fdf4;border:1px dashed #16a34a;border-radius:12px;padding:10px;font-size:13px;font-weight:700}
.foot{font-size:11px;opacity:.75;margin-top:18px;line-height:1.6}
.confetti{position:fixed;top:-10px;width:9px;height:15px;z-index:9;animation:fall 2.6s linear forwards}
@keyframes fall{to{transform:translateY(105vh) rotate(720deg);opacity:.2}}
</style></head><body>
<div class="wrap">
  <div class="badge">COACH HITESH ZALA</div>
  <h1>Spin Karo,<br><span>JACKPOT</span> Jeeto!</h1>
  <div class="sub">7 Din FREE Workout + Diet Plan jeetne ka chance!<br>Har spin me kuch na kuch pakka milega</div>
  <div id="counter" style="display:inline-block;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.35);padding:6px 16px;border-radius:999px;font-size:13px;font-weight:700;margin-bottom:14px"></div>

  <div class="card" id="formCard">
    <label>Aapka Naam</label>
    <input id="name" placeholder="Jaise: Ramesh Patel" autocomplete="name">
    <label>Mobile Number (WhatsApp wala)</label>
    <input id="phone" placeholder="10 digit number" inputmode="numeric" maxlength="13" autocomplete="tel">
    <label>Aapka Goal kya hai?</label>
    <select id="goal">
      <option>Weight kam karna hai</option>
      <option>Weight badhana hai</option>
      <option>Energy aur fitness chahiye</option>
      <option>Sirf free checkup karwana hai</option>
    </select>
    <div class="consent">Spin karne par Coach Hitesh aapko WhatsApp/call par aapke offer ke baare me sampark kar sakte hain. Ek mobile number se sirf ek spin hoga.</div>
  </div>

  <div class="wheelbox">
    <div class="pointer"></div>
    <div id="wheel"></div>
    <div class="hub">COACH<br>HITESH</div>
  </div>
  <button id="spinBtn">SPIN KARO</button>
  <div id="msg"></div>

  <div class="result" id="result">
    <div class="win">BADHAI HO! AAP JEETE</div>
    <h2 id="rTitle"></h2>
    <p id="rDesc"></p>
    <div class="valid">Is screen ka screenshot le lo. Offer 7 din ke andar valid hai.<br>Coach Hitesh jald aapko WhatsApp par sampark karenge.</div>
  </div>

  <div class="foot">Ye offers Coach Hitesh Zala ki taraf se hain. Ye koi official Herbalife scheme nahi hai.<br>Products nutrition support ke liye hain, ilaaj nahi. Doctor ki salah sabse upar hai.</div>
</div>
<script>
var LABELS=['JACKPOT','1 DAY WORKOUT','FREE CHECKUP','DIET PLAN','3 DAY ONLINE','FAMILY CHECKUP','HEALTH SESSION','HEALTH TIPS'];
var wheel=document.getElementById('wheel');
LABELS.forEach(function(t,i){
  var s=document.createElement('span');s.className='lab';s.textContent=t;
  s.style.transform='rotate('+(i*45)+'deg) translateY(-116px)';wheel.appendChild(s);
});
var rotation=0,busy=false;
fetch('/api/stats').then(function(r){return r.json()}).then(function(d){
  if(d.count>0)document.getElementById('counter').textContent='Ab tak '+d.count+' logo ne spin kiya hai';
  else document.getElementById('counter').style.display='none';
}).catch(function(){document.getElementById('counter').style.display='none';});
function confetti(){
  var colors=['#facc15','#22c55e','#ec4899','#0ea5e9','#f59e0b'];
  for(var i=0;i<70;i++){var d=document.createElement('div');d.className='confetti';
    d.style.left=Math.random()*100+'vw';d.style.background=colors[i%5];
    d.style.animationDelay=(Math.random()*.7)+'s';document.body.appendChild(d);
    setTimeout(function(el){el.remove()},3600,d);}
}
document.getElementById('spinBtn').addEventListener('click',async function(){
  if(busy)return;
  var name=document.getElementById('name').value.trim();
  var phone=document.getElementById('phone').value.trim();
  var goal=document.getElementById('goal').value;
  var msg=document.getElementById('msg'),btn=this;
  if(name.length<2){msg.textContent='Pehle apna naam likho.';return;}
  if(phone.replace(/\D/g,'').length<10){msg.textContent='Sahi mobile number likho.';return;}
  busy=true;btn.disabled=true;msg.textContent='Chakra ghum raha hai...';
  try{
    var r=await fetch('/api/spin',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:name,phone:phone,goal:goal,source:(new URLSearchParams(location.search).get('ref')||'')})});
    var data=await r.json();
    if(!r.ok){msg.textContent=data.error+(data.offer?' Aapka offer tha: '+data.offer:'');busy=false;btn.disabled=false;return;}
    var desired=(360-(data.segment*45))%360;
    var current=((rotation%360)+360)%360;
    rotation+=2160+(((desired-current)+360)%360);
    wheel.style.transform='rotate('+rotation+'deg)';
    setTimeout(function(){
      msg.textContent='';
      document.getElementById('rTitle').textContent=data.title;
      document.getElementById('rDesc').textContent=data.name+', '+data.desc;
      document.getElementById('result').style.display='block';
      document.getElementById('formCard').style.display='none';
      btn.style.display='none';confetti();
      document.getElementById('result').scrollIntoView({behavior:'smooth'});
    },4750);
  }catch(e){msg.textContent='Net slow hai, phir try karo.';busy=false;btn.disabled=false;}
});
</script></body></html>
`;
const ADMIN_HTML = `<!doctype html>
<html lang="hi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Spin List — Coach Hitesh</title>
<style>
*{box-sizing:border-box;margin:0;font-family:system-ui,-apple-system,'Segoe UI',sans-serif}
body{background:#052e16;color:#fff;padding:18px 14px 30px;min-height:100vh}
.wrap{max-width:640px;margin:0 auto}
h1{font-size:24px} .sub{opacity:.85;font-size:14px;margin:4px 0 16px}
.card{background:#fff;color:#14532d;border-radius:18px;padding:16px;margin-bottom:14px;box-shadow:0 10px 26px rgba(0,0,0,.35)}
input{width:100%;padding:13px;border:2px solid #bbf7d0;border-radius:12px;font-size:16px;background:#f0fdf4;color:#14532d;outline:none}
button{border:0;border-radius:999px;padding:12px 24px;font-size:15px;font-weight:800;cursor:pointer;background:#16a34a;color:#fff}
button.gold{background:linear-gradient(180deg,#fde047,#f59e0b);color:#422006}
.stats{display:flex;gap:10px;margin-bottom:14px}
.stat{flex:1;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);border-radius:16px;padding:12px;text-align:center}
.stat b{font-size:26px;display:block}.stat span{font-size:12px;opacity:.85}
.lead{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
.lead h3{font-size:17px}.lead .meta{font-size:13px;color:#4b5563;line-height:1.55;margin-top:2px}
.offer{display:inline-block;background:#fef9c3;color:#854d0e;font-weight:800;font-size:12px;padding:4px 10px;border-radius:999px;margin-top:6px}
.actions{display:flex;flex-direction:column;gap:7px;flex-shrink:0}
.actions a,.actions button{text-decoration:none;text-align:center;border-radius:999px;padding:9px 16px;font-size:13px;font-weight:800}
.wa{background:#25d366;color:#fff}.call{background:#e0f2fe;color:#075985}.del{background:#fee2e2;color:#991b1b}
.row{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px}
#msg{font-weight:700;margin-top:10px}
</style></head><body>
<div class="wrap">
  <h1>Spin List — Coach Hitesh</h1>
  <div class="sub">Jisne bhi spin kiya, uska naam, number aur offer yaha dikhega.</div>

  <div class="card" id="loginCard">
    <input id="pass" type="password" placeholder="Admin password likho">
    <div style="height:12px"></div>
    <button class="gold" id="loginBtn" style="width:100%">List Dekho</button>
    <div id="msg"></div>
  </div>

  <div id="panel" style="display:none">
    <div class="stats">
      <div class="stat"><b id="total">0</b><span>Total Spin</span></div>
      <div class="stat"><b id="today">0</b><span>Aaj ke Spin</span></div>
    </div>
    <div class="row">
      <button id="refresh">Refresh</button>
      <button class="gold" id="csv">CSV Download</button>
    </div>
    <input id="search" placeholder="Naam ya number se dhundho..." style="margin-bottom:14px">
    <div id="list"></div>
  </div>
</div>
<script>
var leads=[],key=sessionStorage.getItem('spinAdminKey')||'';
function esc(s){return String(s||'').replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function fmtDate(d){try{return new Date(d).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}catch(e){return d}}
async function load(){
  document.getElementById('msg').textContent='Khul raha hai, thoda ruko...';
  var r;
  try{ r=await fetch('/api/admin/leads',{headers:{'x-admin-key':key}}); }
  catch(e){ document.getElementById('msg').textContent='Net slow hai, phir dabao.'; return false; }
  var data=await r.json();
  if(!r.ok){document.getElementById('msg').textContent=data.error||'Password galat hai.';return false;}
  leads=data.leads;render();return true;
}
function render(){
  var q=document.getElementById('search').value.toLowerCase();
  var todayStr=new Date().toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'});
  document.getElementById('total').textContent=leads.length;
  document.getElementById('today').textContent=leads.filter(function(l){
    return new Date(l.created_at).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})===todayStr}).length;
  var html='';
  leads.filter(function(l){return !q||l.name.toLowerCase().includes(q)||l.phone.includes(q)}).forEach(function(l){
    var waText=encodeURIComponent('Namaste '+l.name+' ji, main Coach Hitesh Zala. Aapne spin me "'+l.offer+'" jeeta hai. Kya main aapko iski jaankari dun?');
    html+='<div class="card"><div class="lead"><div><h3>'+esc(l.name)+'</h3>'
      +'<div class="meta">'+esc(l.phone)+'<br>'+esc(l.goal||'')+(l.source?'<br>Kaha se aaya: '+esc(l.source):'')+'<br>'+fmtDate(l.created_at)+'</div>'
      +'<span class="offer">'+esc(l.offer)+'</span></div>'
      +'<div class="actions"><a class="wa" target="_blank" href="https://wa.me/91'+esc(l.phone)+'?text='+waText+'">WhatsApp</a>'
      +'<a class="call" href="tel:+91'+esc(l.phone)+'">Call</a>'
      +'<button class="del" onclick="delLead('+l.id+')">Delete</button></div></div></div>';
  });
  document.getElementById('list').innerHTML=html||'<div class="card">Abhi tak kisi ne spin nahi kiya. Link share karo!</div>';
}
async function delLead(id){
  if(!confirm('Ye entry delete kar dun?'))return;
  await fetch('/api/admin/leads/'+id,{method:'DELETE',headers:{'x-admin-key':key}});load();
}
document.getElementById('loginBtn').addEventListener('click',async function(){
  key=document.getElementById('pass').value.trim();
  if(await load()){sessionStorage.setItem('spinAdminKey',key);
    document.getElementById('loginCard').style.display='none';
    document.getElementById('panel').style.display='block';}
});
document.getElementById('refresh').addEventListener('click',load);
document.getElementById('search').addEventListener('input',render);
document.getElementById('csv').addEventListener('click',function(){
  var rows=[['Naam','Mobile','Goal','Offer','Time']].concat(leads.map(function(l){
    return [l.name,l.phone,l.goal||'',l.offer,fmtDate(l.created_at)]}));
  var csv=rows.map(function(r){return r.map(function(c){return '"'+String(c).replace(/"/g,'""')+'"'}).join(',')}).join('\\n');
  var a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\\ufeff'+csv],{type:'text/csv'}));
  a.download='spin-list.csv';a.click();
});
if(key){load().then(function(ok){if(ok){document.getElementById('loginCard').style.display='none';
  document.getElementById('panel').style.display='block';}});}
</script></body></html>
`;

// ---------- storage ----------
let pool = null;
let storageMode = 'file';
async function initStorage() {
  if (process.env.DATABASE_URL) {
    try {
      const { Pool } = require('pg');
      pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
      await pool.query(`CREATE TABLE IF NOT EXISTS leads (
        id SERIAL PRIMARY KEY, name TEXT NOT NULL, phone TEXT UNIQUE NOT NULL,
        goal TEXT, offer TEXT NOT NULL, source TEXT, created_at TIMESTAMPTZ DEFAULT now())`);
      await pool.query('ALTER TABLE leads ADD COLUMN IF NOT EXISTS source TEXT');
      storageMode = 'postgres';
      console.log('Storage: Postgres');
      return;
    } catch (e) { console.error('Postgres failed, using file:', e.message); pool = null; }
  }
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, '[]');
  console.log('Storage: local file');
}
function fileRead() { try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { return []; } }
function fileWrite(rows) { fs.writeFileSync(DATA_FILE, JSON.stringify(rows, null, 2)); }

async function findByPhone(phone) {
  if (pool) { const r = await pool.query('SELECT * FROM leads WHERE phone=$1', [phone]); return r.rows[0] || null; }
  return fileRead().find(x => x.phone === phone) || null;
}
async function insertLead(lead) {
  if (pool) {
    const r = await pool.query('INSERT INTO leads(name,phone,goal,offer,source) VALUES($1,$2,$3,$4,$5) RETURNING *',
      [lead.name, lead.phone, lead.goal, lead.offer, lead.source || '']);
    return r.rows[0];
  }
  const rows = fileRead();
  const row = { id: Date.now(), ...lead, created_at: new Date().toISOString() };
  rows.push(row); fileWrite(rows); return row;
}
async function listLeads() {
  if (pool) { const r = await pool.query('SELECT * FROM leads ORDER BY created_at DESC'); return r.rows; }
  return fileRead().slice().reverse();
}
async function deleteLead(id) {
  if (pool) { await pool.query('DELETE FROM leads WHERE id=$1', [id]); return; }
  fileWrite(fileRead().filter(x => String(x.id) !== String(id)));
}

// ---------- helpers ----------
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise(resolve => {
    let d = ''; req.on('data', c => { d += c; if (d.length > 20000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch { resolve({}); } });
  });
}
function isAdmin(req) {
  const key = req.headers['x-admin-key'] || '';
  const hash = crypto.createHash('sha256').update(String(key)).digest('hex');
  const a = Buffer.from(hash), b = Buffer.from(ADMIN_KEY_HASH);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now(); const arr = (hits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now); hits.set(ip, arr); return arr.length > 20;
}
function cleanPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/stats') { const rows = await listLeads(); return send(res, 200, { count: rows.length }); }
    if (url.pathname === '/health') return send(res, 200, { ok: true, storage: storageMode });
    if (url.pathname === '/' ) return send(res, 200, INDEX_HTML, 'text/html; charset=utf-8');
    if (url.pathname === '/admin') return send(res, 200, ADMIN_HTML, 'text/html; charset=utf-8');

    if (url.pathname === '/api/spin' && req.method === 'POST') {
      const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
      if (rateLimited(String(ip))) return send(res, 429, { error: 'Thoda ruk kar try karo.' });
      const body = await readBody(req);
      const name = String(body.name || '').trim().slice(0, 60);
      const phone = cleanPhone(body.phone);
      const goal = String(body.goal || '').trim().slice(0, 60);
      const source = String(body.source || '').trim().slice(0, 40);
      if (name.length < 2) return send(res, 400, { error: 'Apna naam likho.' });
      if (!/^[6-9]\d{9}$/.test(phone)) return send(res, 400, { error: 'Sahi 10 digit mobile number likho.' });
      const existing = await findByPhone(phone);
      if (existing) return send(res, 409, { error: 'Is number se spin ho chuka hai.', offer: existing.offer });
      const idx = pickOffer();
      const offer = OFFERS[idx];
      await insertLead({ name, phone, goal, offer: offer.title, source });
      return send(res, 200, { segment: idx, title: offer.title, desc: offer.desc, name });
    }

    if (url.pathname === '/api/admin/leads' && req.method === 'GET') {
      if (!isAdmin(req)) return send(res, 401, { error: 'Password galat hai.' });
      return send(res, 200, { leads: await listLeads() });
    }
    const del = url.pathname.match(/^\/api\/admin\/leads\/(\d+)$/);
    if (del && req.method === 'DELETE') {
      if (!isAdmin(req)) return send(res, 401, { error: 'Password galat hai.' });
      await deleteLead(del[1]); return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'Not found' });
  } catch (e) { console.error(e); return send(res, 500, { error: 'Server error, phir try karo.' }); }
});

initStorage().then(() => server.listen(PORT, () => console.log('Spin server on port', PORT)));
