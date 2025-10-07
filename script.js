/* script.js - Messaro (full client-side logic)
   - Visitor counter (CountAPI + fallback)
   - Mess rendering with accent cycling and lazy map embeds
   - Search / filters
   - Request forms: mess requests and menu requests (local + optional Sheets POST)
   - Owner login & daily menu submission (local + optional Sheets POST)
   - Admin login & approval workflow (local demo + optional Sheets auth)
   - Utilities: toast, nav toggle, CSV export helpers
   NOTE: For persistence across devices, deploy Google Apps Script and set SHEETS_ENDPOINT to that URL.
*/

/* ================== CONFIG ================== */

// If you deploy Apps Script web app, paste URL here to enable persistence:
let SHEETS_ENDPOINT = ''; // Example: 'https://script.google.com/macros/s/ABCDE/exec'

// CountAPI config (public global count)
const COUNTAPI_NAMESPACE = 'final-mess-website';
const COUNTAPI_KEY = 'main-page';
const COUNTAPI_URL = `https://api.countapi.xyz/hit/${COUNTAPI_NAMESPACE}/${COUNTAPI_KEY}`;

/* =========== DEMO ADMIN CREDENTIALS (INSECURE - DEMO ONLY) ===========
   These are embedded client-side for convenience in demo/offline mode.
   ADMIN EMAIL: adityasj070@gmail.com
   ADMIN PASSWORD: Dadu@2176
   WARNING: For production, remove these and use server-side auth.
*/
const DEMO_ADMIN = { email: 'adityasj070@gmail.com', password: 'Dadu@2176' };
function checkDemoAdminCredentials(email, secret){
  return (String(email).trim() === DEMO_ADMIN.email && String(secret) === DEMO_ADMIN.password);
}

/* ================== SAMPLE DATA (replaceable) ==================
   Basic mess list used to render home cards. Replace or load from server.
*/
const SAMPLE_MESSES = [
  { id:'m1', name:'Ashirvad Lunch Home', phone:'09922509141', full:'80', half:'60', address:'plot no: 183, sector 26, Akurdi Railway Station Rd, Sector No. 26, Pradhikaran, Nigdi, Pune, Pimpri-Chinchwad, Maharashtra 411044', menu: "Full Thali: Rice, Curry, Chapati", cuisine: 'both', rating: 3.8 },
  { id:'m2', name:'Atithi Lunch Home', phone:'8459366781', full:'80', half:'60', address:'173/2-50, Sector No. 26, Pradhikaran, Nigdi, Pimpri-Chinchwad, Maharashtra 411044', menu: "Full Thali: Rice, Curry, Chapati", cuisine: 'both', rating: 3.9 },
  { id:'m3', name:'AWONE', phone:'', full:'80', half:'60', address:'Bhakti Shakti Chowk, Sector Number 23, Sector No. 24, Pradhikaran, Nigdi, Pune, Pimpri-Chinchwad, Maharashtra 411044', menu: "Full Thali", cuisine: 'nonveg', rating: 4.1 },
  { id:'m4', name:'Shree Swami Samarth Bhojanalaya', phone:'7263824548', full:'100', half:'', address:'Vaishnavi Devi Mandir, back side, near Akurdi Railway Station Road, Gawade Wada, Pradhikaran, Nigdi, Pimpri-Chinchwad, Maharashtra 411035', menu: "Full Thali: local specialties", cuisine: 'veg', rating: 4.0 }
];

/* Accent classes to cycle through for cards */
const ACCENTS = ['accent-indigo','accent-teal','accent-amber','accent-rose','accent-emerald','accent-sky'];

/* ================== VISITOR COUNTER ================== */
async function initVisitorCounter(){
  const el = document.getElementById('visitor-count');
  if(!el) return;
  try {
    const resp = await fetch(COUNTAPI_URL, { cache: 'no-store' });
    if(resp.ok){
      const data = await resp.json();
      el.textContent = data.value;
      sessionStorage.setItem('visitor-counted', '1');
      return;
    }
    throw new Error('CountAPI non-ok');
  } catch(e) {
    // fallback to local count per-browser
    try {
      const key = 'local_visitor_count';
      let n = parseInt(localStorage.getItem(key) || '0', 10);
      if(!sessionStorage.getItem('visitor-counted')){
        n = n + 1;
        localStorage.setItem(key, String(n));
        sessionStorage.setItem('visitor-counted', '1');
      }
      el.textContent = n;
    } catch(err) {
      el.textContent = 'n/a';
    }
  }
}

/* ================== RENDERING MESSES (HOME) ================== */
function makeBadge(text){
  const b = document.createElement('div');
  b.className = 'badge';
  b.textContent = text;
  return b;
}

function createMessCard(mess, idx){
  const tpl = document.getElementById('mess-card-tpl');
  if(!tpl) {
    // fallback simple card
    const div = document.createElement('div');
    div.className = 'card';
    div.textContent = mess.name;
    return div;
  }
  const node = tpl.content.cloneNode(true);
  const card = node.querySelector('.mess-card');
  card.classList.add(ACCENTS[idx % ACCENTS.length]);

  const titleEl = node.querySelector('.card-title');
  const ratingEl = node.querySelector('.card-rating');
  const menuEl = node.querySelector('.menu-preview');
  const badgesEl = node.querySelector('.badges');
  const addressEl = node.querySelector('.address');

  titleEl.textContent = mess.name || 'Unnamed';
  ratingEl.textContent = (typeof mess.rating !== 'undefined') ? String(mess.rating) : '—';
  menuEl.textContent = "Today's Menu: " + (mess.menu || 'Not listed');
  addressEl.textContent = mess.address || '';

  // badges
  if(mess.cuisine) badgesEl.appendChild(makeBadge(String(mess.cuisine).toUpperCase()));
  if(mess.full) badgesEl.appendChild(makeBadge('₹' + mess.full));
  if(mess.half) badgesEl.appendChild(makeBadge('₹' + mess.half));

  // actions
  const callBtn = node.querySelector('.call-btn');
  const viewBtn = node.querySelector('.view-map');
  const mapHolder = card.querySelector('.map-placeholder');

  callBtn.addEventListener('click', () => {
    if(mess.phone) window.location.href = 'tel:' + mess.phone;
    else showToast('Phone number not available for this mess', 2000);
  });

  viewBtn.addEventListener('click', () => {
    if(mapHolder.style.display === 'block'){
      mapHolder.style.display = 'none';
      mapHolder.innerHTML = '';
      viewBtn.textContent = 'View on map';
      return;
    }
    // lazy load google maps embed
    const q = encodeURIComponent(mess.address || mess.name || '');
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.google.com/maps?q=${q}&output=embed`;
    iframe.loading = 'lazy';
    iframe.style.width = '100%';
    iframe.style.height = '220px';
    iframe.style.border = '0';
    iframe.style.borderRadius = '8px';
    mapHolder.innerHTML = '';
    mapHolder.appendChild(iframe);
    mapHolder.style.display = 'block';
    viewBtn.textContent = 'Hide map';
    // smooth scroll to map
    setTimeout(()=> iframe.scrollIntoView({behavior:'smooth'}), 100);
  });

  return node;
}

function renderMesses(list){
  const grid = document.getElementById('messes-grid');
  if(!grid) return;
  grid.innerHTML = '';
  list.forEach((m, i) => {
    const node = createMessCard(m, i);
    grid.appendChild(node);
  });
}

/* ================== APPROVED MENUS RENDER ================== */
function renderApprovedMenus(menus){
  const container = document.getElementById('approved-menus');
  if(!container) return;
  container.innerHTML = '';
  if(!Array.isArray(menus) || menus.length === 0){
    container.innerHTML = '<div class="card small">No approved menus yet.</div>';
    return;
  }
  menus.forEach(m => {
    const c = document.createElement('div');
    c.className = 'card';
    c.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;"><strong>${escapeHtml(m.messName)}</strong><div class="status-badge">Approved</div></div>
                   <div class="small muted" style="margin-top:8px;">${escapeHtml(m.date || '')} — ${escapeHtml(m.mealType || '')}</div>
                   <div class="menu-preview small" style="margin-top:8px;">${escapeHtml(m.items || '')}</div>`;
    container.appendChild(c);
  });
}

/* ================== SEARCH & FILTERS ================== */
function setupFilters(){
  document.querySelectorAll('.filters .pill').forEach(p => {
    p.addEventListener('click', () => {
      document.querySelectorAll('.filters .pill').forEach(x=>x.classList.remove('active'));
      p.classList.add('active');
      const f = p.dataset.filter;
      let list = SAMPLE_MESSES.slice();
      if(f === 'veg') list = list.filter(x => (x.cuisine||'').toLowerCase().includes('veg'));
      if(f === 'nonveg') list = list.filter(x => (x.cuisine||'').toLowerCase().includes('non'));
      if(f === 'both') list = list.filter(x => (x.cuisine||'').toLowerCase().includes('both') || !x.cuisine);
      renderMesses(list);
    });
  });

  const si = document.getElementById('search-input');
  if(si) si.addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase().trim();
    const list = SAMPLE_MESSES.filter(m => ((m.name + ' ' + (m.menu||'') + ' ' + (m.address||'')).toLowerCase().includes(q)));
    renderMesses(list);
  });
}

/* ================== LOCAL PERSISTENCE HELPERS ================== */
function saveRequestLocal(payload){
  const key = 'fm_requests_v1';
  const list = JSON.parse(localStorage.getItem(key) || '[]');
  list.push(payload);
  localStorage.setItem(key, JSON.stringify(list));
}

function saveMenuRequestLocal(payload){
  const key = 'fm_menu_requests_v1';
  const list = JSON.parse(localStorage.getItem(key) || '[]');
  list.push(payload);
  localStorage.setItem(key, JSON.stringify(list));
}

function saveMenuLocal(payload){
  const key = 'fm_menus_v1';
  const list = JSON.parse(localStorage.getItem(key) || '[]');
  list.push(payload);
  localStorage.setItem(key, JSON.stringify(list));
}

/* ================== Google Sheets POST helper ================== */
async function postToGoogleSheet(payload){
  if(!SHEETS_ENDPOINT) return { ok:false, error:'no-endpoint' };
  try {
    const resp = await fetch(SHEETS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await resp.json();
    return { ok:true, data: json };
  } catch(e) {
    return { ok:false, error: String(e) };
  }
}

/* ================== AUTH (owner/admin) ================== */
async function authLogin(email, secret){
  if(!SHEETS_ENDPOINT) return { ok:false, error:'no-endpoint' };
  try {
    const resp = await fetch(SHEETS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action:'auth', email, secret })
    });
    const data = await resp.json();
    return data;
  } catch(e) {
    return { ok:false, error: String(e) };
  }
}

/* ================== ADMIN MENU REQUEST APPROVAL (local helpers) ================== */
/* These are used by the admin UI when running in demo/local mode. They modify localStorage lists. */

function loadPendingMenusLocal(){
  const list = JSON.parse(localStorage.getItem('fm_menus_v1') || '[]');
  return list.filter(m => (m.status || 'pending') === 'pending');
}

function loadMenuRequestsLocal(){
  return JSON.parse(localStorage.getItem('fm_menu_requests_v1') || '[]');
}

function reviewMenuLocal(idOrTs, status, adminEmail){
  const key = 'fm_menus_v1';
  const list = JSON.parse(localStorage.getItem(key) || '[]');
  for(let i=0;i<list.length;i++){
    if(list[i].id === idOrTs || list[i].ts === idOrTs){
      list[i].status = status;
      list[i].reviewedBy = adminEmail || (sessionStorage.getItem('mm_admin') ? JSON.parse(sessionStorage.getItem('mm_admin')).email : 'admin');
      list[i].reviewedAt = new Date().toISOString();
      localStorage.setItem(key, JSON.stringify(list));
      return true;
    }
  }
  return false;
}

function approveMenuRequestLocal(index){
  const reqKey = 'fm_menu_requests_v1';
  const reqs = JSON.parse(localStorage.getItem(reqKey) || '[]');
  if(index < 0 || index >= reqs.length) return false;
  const req = reqs.splice(index, 1)[0];
  localStorage.setItem(reqKey, JSON.stringify(reqs));

  // move to menus as pending
  const menusKey = 'fm_menus_v1';
  const menus = JSON.parse(localStorage.getItem(menusKey) || '[]');
  const entry = {
    id: 'mreq_' + Date.now(),
    messName: req.messName || 'Unnamed',
    date: req.date || new Date().toISOString().slice(0,10),
    mealType: req.mealType || '',
    items: req.items || '',
    status: 'pending',
    ts: new Date().toISOString()
  };
  menus.push(entry);
  localStorage.setItem(menusKey, JSON.stringify(menus));
  return true;
}

function rejectMenuRequestLocal(index){
  const reqKey = 'fm_menu_requests_v1';
  const reqs = JSON.parse(localStorage.getItem(reqKey) || '[]');
  if(index < 0 || index >= reqs.length) return false;
  reqs.splice(index, 1);
  localStorage.setItem(reqKey, JSON.stringify(reqs));
  return true;
}

/* ================== UTILITY (toast, csv export, escape) ================== */
function showToast(msg, timeout=2400){
  let t = document.getElementById('mm-toast');
  if(!t){
    t = document.createElement('div');
    t.id = 'mm-toast';
    t.style.position = 'fixed';
    t.style.bottom = '18px';
    t.style.left = '50%';
    t.style.transform = 'translateX(-50%)';
    t.style.background = 'rgba(0,0,0,0.7)';
    t.style.color = 'white';
    t.style.padding = '10px 14px';
    t.style.borderRadius = '10px';
    t.style.zIndex = '9999';
    t.style.transition = 'opacity .18s ease';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.style.opacity = '1';
  setTimeout(()=>{ t.style.opacity = '0'; }, timeout);
}

function downloadCSVFromArray(rows, filename='export.csv'){
  const csv = rows.map(r => r.map(c => JSON.stringify(String(c||''))).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(s){
  if(!s) return '';
  return String(s).replace(/[&<>"'`=\/]/g, function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','/':'&#x2F;','`':'&#x60;','=':'&#x3D;'}[c];
  });
}

/* ================== NAV TOGGLE (mobile) ================== */
function setupNavToggle(){
  const btn = document.getElementById('nav-toggle');
  const nav = document.getElementById('main-nav');
  if(!btn || !nav) return;
  btn.addEventListener('click', ()=>{
    const open = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', String(!open));
    if(!open){
      nav.style.display = 'flex';
      nav.style.flexDirection = window.innerWidth < 640 ? 'column' : 'row';
    } else {
      nav.style.display = 'none';
    }
  });
  window.addEventListener('resize', ()=>{
    if(window.innerWidth >= 640){ nav.style.display = 'flex'; nav.style.flexDirection = 'row'; }
    else { nav.style.display = 'none'; btn.setAttribute('aria-expanded','false'); }
  });
}

/* ================== INIT (DOMContentLoaded) ================== */
document.addEventListener('DOMContentLoaded', function(){
  // Core initialization for index page
  initVisitorCounter();
  renderMesses(SAMPLE_MESSES);
  setupFilters();
  setupNavToggle();
  renderApprovedMenus([]); // placeholder until server data is loaded

  // If there are elements that rely on this script on other pages, they may attach their own handlers
  // (request/owner/admin pages include small inline scripts that call helpers in this file).
});

/* ================== EXPORTS (for inline page scripts) ==================
   The HTML pages include small inline scripts that call functions defined here.
   Export commonly used helpers to window for ease of access.
*/
window.SHEETS_ENDPOINT = SHEETS_ENDPOINT;
window.postToGoogleSheet = postToGoogleSheet;
window.saveRequestLocal = saveRequestLocal;
window.saveMenuRequestLocal = saveMenuRequestLocal;
window.saveMenuLocal = saveMenuLocal;
window.authLogin = authLogin;
window.checkDemoAdminCredentials = checkDemoAdminCredentials;
window.reviewMenuLocal = reviewMenuLocal;
window.approveMenuRequestLocal = approveMenuRequestLocal;
window.rejectMenuRequestLocal = rejectMenuRequestLocal;
window.downloadCSVFromArray = downloadCSVFromArray;
window.renderMesses = renderMesses;
window.renderApprovedMenus = renderApprovedMenus;
window.showToast = showToast;

/* End of script.js */
