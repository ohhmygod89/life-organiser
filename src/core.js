'use strict';
/* ============================================================
   Life Organiser — core: constants, store, state, shell, routing,
   menus, dialogs, Home / Tasks / Archive / Search views.
   Item types live in types/*.js and register into TYPE_VIEWS.
   ============================================================ */

/* ---------- constants ---------- */
const TOUCH = matchMedia('(pointer:coarse)').matches;
const COLORS = {blue:'#007aff',indigo:'#5856d6',violet:'#af52de',rose:'#ff2d55',red:'#ff3b30',orange:'#ff9500',amber:'#ffb300',green:'#34c759',teal:'#30b0c7',slate:'#8e8e93'};
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
/* Every drag in the app: the mouse uses the scripted drag (a native link drag makes Chrome offer "Create split view"),
   and no text gets selected from the moment an item is picked up until it is dropped. */
if(window.Sortable){ const make = Sortable.create.bind(Sortable);
  const on = () => { document.body.classList.add('no-select'); try{ getSelection().removeAllRanges(); }catch(e){} };
  const off = () => document.body.classList.remove('no-select');
  Sortable.create = (el, o={}) => make(el, {forceFallback:true, fallbackOnBody:true, ...o,
    onChoose(e){ on(); o.onChoose?.(e); }, onUnchoose(e){ off(); o.onUnchoose?.(e); },
    onStart(e){ on(); active = true; o.onStart?.(e); }, onEnd(e){ off(); active = false; o.onEnd?.(e); sweepSoon(); }});
  /* After a drop nothing of the drag may stay on screen: remove any leftover floating copy of the dragged element
     (Sortable's fallback clone) and its highlight classes once no drag is running. */
  const sweep = () => { if(active) return;
    $$('body > .sortable-fallback, body > .dragging').forEach(el => el.remove());
    $$('.sortable-chosen, .sortable-ghost, .sortable-drag, .ghost-card, .gt-ghostrow, .gt-chosen').forEach(el => el.classList.remove('sortable-chosen','sortable-ghost','sortable-drag','ghost-card','gt-ghostrow','gt-chosen'));
    if(!document.querySelector('.sortable-fallback, body > .dragging')) off(); };
  const sweepSoon = () => { setTimeout(sweep, 0); setTimeout(sweep, 400); };
  document.addEventListener('pointerup', () => { if(!active) sweepSoon(); }, true);
  /* If the mouse is released outside the page (e.g. over the window around the app), the page never hears it and the
     card would stay "held". The next move with no button down, or the window losing focus, finishes the drop there. */
  let active = false, last = {x:0, y:0};
  const release = () => { if(!active) return; active = false;
    for(const [T, type] of [[window.PointerEvent||MouseEvent, 'pointerup'], [MouseEvent, 'mouseup']])
      document.dispatchEvent(new T(type, {bubbles:true, cancelable:true, clientX:last.x, clientY:last.y, pointerType:'mouse', isPrimary:true, button:0})); };
  document.addEventListener('pointermove', e => { if(!active || e.pointerType!=='mouse') return; last = {x:e.clientX, y:e.clientY}; if(e.buttons===0) release(); }, true);
  document.addEventListener('mousemove', e => { if(active && e.buttons===0) release(); }, true);
  window.addEventListener('blur', release); }
/* No browser typing suggestions (the remembered-entries dropdown) in any box: every input and text area, including
   ones drawn later, gets autocomplete="off". Spell check and the app's own lists (e.g. bill categories) still work. */
{ const noSuggest = root => (root.querySelectorAll ? root : document).querySelectorAll('input:not([autocomplete]), textarea:not([autocomplete])').forEach(el => el.setAttribute('autocomplete','off'));
  noSuggest(document);
  new MutationObserver(ms => { for(const m of ms) for(const n of m.addedNodes) if(n.nodeType===1){ if(n.matches('input, textarea') && !n.hasAttribute('autocomplete')) n.setAttribute('autocomplete','off'); else noSuggest(n); } })
    .observe(document.documentElement, {childList:true, subtree:true}); }
/* Right-click does nothing unless a feature offers its own menu there (menu items, cards). Text fields keep the
   browser's menu for copy, paste and spelling. */
document.addEventListener('contextmenu', e => { if(e.defaultPrevented || e.target.closest?.('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return; e.preventDefault(); });
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTH = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAY = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const CUR_YEAR = new Date().getFullYear();
const HOME_DAYS = 30;          // collection dates show on Home this many days ahead
const TASK_DAYS = 7;           // task due dates show in Home's This week panel this many days ahead

const ICON = {
  kanban:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3.5" y="4" width="4.5" height="14" rx="1.3"/><rect x="9.75" y="4" width="4.5" height="9" rx="1.3"/><rect x="16" y="4" width="4.5" height="11.5" rx="1.3"/></svg>',
  note:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M7 3.5h7l4.5 4.5v12.5H7z"/><path d="M14 3.5V8h4.5M10 12.5h5.5M10 16h5.5"/></svg>',
  collection:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10"/></svg>',
  tracker:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 17.5 9 11l4 3.5 7.5-8.5"/></svg>',
  bills:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="15" rx="2.2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><circle cx="9" cy="14.5" r="1.3" fill="currentColor"/><circle cx="15" cy="14.5" r="1.3" fill="currentColor"/></svg>',
  checklist:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m4 7 2 2 3.5-3.5M4 15.5l2 2 3.5-3.5M13 7.5h7M13 16h7"/></svg>',
  home:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4z"/></svg>',
  tasks:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  archive:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/></svg>',
  search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  more:'<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>',
  sidebar:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M9.5 4.5v15"/></svg>',
  grip:'<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
  plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  chev:'<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="m7 9 5 5 5-5"/></svg>',
  rtUl:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor" stroke="none"/></svg>',
  rtOl:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 4.5 5 4v4M3.8 14.2c.3-.6 2.2-.8 2.2.3 0 .9-2.2 1.6-2.2 2.5H6.2" stroke-width="1.5"/></svg>',
  rtCk:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="6" height="6" rx="1.5"/><path d="m4.5 7 1.2 1.2L8 5.8"/><rect x="3" y="14" width="6" height="6" rx="1.5"/><path d="M13 7h8M13 17h8"/></svg>',
  rtQ:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 6v12"/><path d="M10 8h10M10 12h10M10 16h6"/></svg>',
  rtLink:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  rtClear:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 5h12M12 5 9 19M4 4l16 16"/></svg>',
  send:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  filter:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M7 12h10M10 17h4"/></svg>',
  view:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3.5" y="4" width="7" height="16" rx="1.8"/><rect x="13.5" y="4" width="7" height="9" rx="1.8"/><rect x="13.5" y="16" width="7" height="4" rx="1.5"/></svg>',
  chevD:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="m7 9 5 5 5-5"/></svg>',
  up:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="m7 14 5-5 5 5"/></svg>',
  pin:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.5 2.5 21.5 8.5l-2 .9-3.6 3.6.6 4.6-1.6 1.6-4-4-5 5-1.2-1.2 5-5-4-4 1.6-1.6 4.6.6 3.6-3.6z"/></svg>',
  pinO:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round"><path d="M15.5 2.5 21.5 8.5l-2 .9-3.6 3.6.6 4.6-1.6 1.6-4.6-4.6-4.6-4.6 1.6-1.6 4.6.6 3.6-3.6z"/><path d="M10.3 14.6 5 19.9"/></svg>',
  x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  check:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"><path d="m5 12 4.5 4.5L19 7"/></svg>',
  cal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  list:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m4 7 2 2 3-3M4 15l2 2 3-3M13 8h7M13 16h7"/></svg>',
  move:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8.5h13.5M15 5l3.5 3.5L15 12M19 15.5H5.5M9 12l-3.5 3.5L9 19"/></svg>',
  notes:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 4h14v16H5zM9 9h6M9 13h6"/></svg>',
  play:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
  bang:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 5v9M12 19h.01"/></svg>',
  flag:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 3h1.8v18H5zM7.5 4h11l-2.5 4.5 2.5 4.5h-11z"/></svg>',
  link:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  sort:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="m8 10 4-4 4 4M8 14l4 4 4-4"/></svg>',
  arrow:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 16.5 16.5 7.5M8.5 7.5h8v8"/></svg>',
};
/* Item types. Kanban, Bills, Tracker and Page are created from New item; a Kanban holds stacks, a Page holds
   blocks (Text, Checklist, Table), and those live as items with a `parent`. */
ICON.page = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M7.5 8h9M7.5 12h9M7.5 16h5" stroke-linecap="round"/></svg>';
ICON.stack = ICON.kanban;
ICON.gantt = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M3.5 5v14"/><rect x="6.5" y="4.5" width="8" height="4" rx="2"/><rect x="10.5" y="10" width="9" height="4" rx="2"/><rect x="7.5" y="15.5" width="6" height="4" rx="2"/></svg>';
ICON.meal = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10"/><path d="M17.5 21V3c-2.2 1.3-3.5 4-3.5 7v3.5h3.5"/></svg>';
const TYPES = {
  kanban:    {label:'Kanban',     color:'slate',  desc:'Stacks of To Do / In Progress / Done columns you drag cards across.'},
  bills:     {label:'Bills',      color:'orange', desc:'Recurring bills and renewals on a yearly timeline, with paid ticks.'},
  tracker:   {label:'Tracker',    color:'indigo', desc:'Dated numbers with a chart: loan rate, balances, weight.'},
  page:      {label:'Page',       color:'amber',  desc:'A page you build from blocks: text, checklists and tables.'},
  gantt:     {label:'Gantt chart',color:'blue',   desc:'Sections of tasks on a timeline: drag bars, link tasks that depend on each other.'},
  meal:      {label:'Meal planner',color:'green', desc:'Plan breakfast, lunch and dinner for each day of a trip. Drag restaurants in and track bookings.'},
  gsection:  {label:'Section',    color:'blue',   part:true},
  stack:     {label:'Stack',      color:'slate',  part:true},
  note:      {label:'Text',       color:'amber',  part:true},
  checklist: {label:'Checklist',  color:'teal',   part:true},
  collection:{label:'Table',      color:'green',  part:true},
};
const isTop = i => !i.parent;                    // stacks and page blocks have a parent
const topOf = i => i?.parent ? itemById(i.parent) || i : i;   // the sidebar item something belongs to
const TYPE_VIEWS = {};
const CHANGELOG = '__CHANGELOG__';
function toggleShowDone(){ S.showDone = !S.showDone; ls.set('lo.showDone', S.showDone?'1':'0'); render(true); }   // filled in by build.py from CHANGELOG.md
const APP_VERSION = '__VERSION__';   // filled by types/*.js

/* ---------- utils ---------- */
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => { const a='abcdefghijklmnopqrstuvwxyz0123456789'; let s=''; const r=crypto.getRandomValues(new Uint8Array(15)); for(const b of r) s+=a[b%36]; return s; }; // 15 chars: PocketBase-compatible ids
const nowIso = () => new Date().toISOString();
const clone = o => o===undefined ? undefined : JSON.parse(JSON.stringify(o));
const colorOf = k => COLORS[k] || k || COLORS.slate;
const ls = {get(k,d=null){try{const v=localStorage.getItem(k); return v===null?d:v}catch(e){return d}}, set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
const ymd = d => d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const today = () => ymd(new Date());
function dayDiff(s){ if(!s) return null; const [y,m,d]=s.split('-').map(Number); const a=new Date(y,m-1,d); const t=new Date(); t.setHours(0,0,0,0); return Math.round((a-t)/864e5); }
function dateLabel(s){ const [y,m,d]=s.split('-').map(Number); return d+' '+MON[m-1]+(y!==CUR_YEAR?' '+y:''); }
/* full date, dd mmm yy (e.g. 15 Nov 26) */
const fullDate = s => { const d=new Date(s+'T00:00:00'); return String(d.getDate()).padStart(2,'0')+' '+MON[d.getMonth()]+' '+String(d.getFullYear()).slice(2); };
/* due label: full date plus how far away, e.g. "15 Nov 26 · In 6d" */
function dueLabel(s){
  const n = dayDiff(s), full = fullDate(s);
  const r = n<0 ? {rel:(-n)+'d overdue', cls:'overdue'} : n===0 ? {rel:'Today', cls:'soon'} : n===1 ? {rel:'Tomorrow', cls:'soon'} : {rel:'In '+n+'d', cls:''};
  return {...r, full, t: full+' · '+r.rel};
}
/* a start–due range in the same style, e.g. "12 – 16 Nov 26", "28 Oct – 03 Nov 26"; sep ' to ' for screen readers */
function dateRange(a, b, sep=' – '){
  if(!a || !b || a===b) return fullDate(a||b);
  const [x, y] = [fullDate(a), fullDate(b)].map(v=>v.split(' '));
  if(x[2]===y[2]) return (x[1]===y[1] && sep===' – ' ? x[0] : x[0]+' '+x[1]) + sep + y.join(' ');
  return x.join(' ') + sep + y.join(' ');
}
const shortDate = iso => { const d=new Date(iso); return d.getDate()+' '+MON[d.getMonth()]+(d.getFullYear()!==CUR_YEAR?' '+d.getFullYear():''); };
const stamp = iso => { const d=new Date(iso); return shortDate(iso)+', '+d.toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'}); };
const plural = (n, w) => n+' '+w+(n===1?'':'s');
function fmtNum(v, dec){ if(v===''||v===null||v===undefined||isNaN(v)) return '—'; return Number(v).toLocaleString('en-AU',{minimumFractionDigits:dec??0, maximumFractionDigits:dec??2}); }

/* ---------- state ---------- */
const S = {
  folders:[], items:[], tasks:[], rows:[], flags:null,
  loaded:{folders:false, items:false, tasks:false, rows:false},
  route:{v:'home', id:null}, q:'', dragging:false,
  collapsed:new Set(JSON.parse(ls.get('lo.collapsed','[]'))),
  tasksView:{sort:ls.get('lo.sort','priority'), mode:ls.get('lo.tasksMode','board'), quick:'open', boards:new Set(), bb:false, og:ls.get('lo.showOngoing','0')==='1'},
  /* Done column: hidden by default on phones, shown on desktop; per device */
  showDone: ls.get('lo.showDone', matchMedia('(max-width:760px)').matches ? '0' : '1') === '1',
  archiveYear:null,
};
const itemById = id => S.items.find(i=>i.id===id);
const folderById = id => S.folders.find(f=>f.id===id);
const itemsIn = fid => S.items.filter(i=>(i.folderId||'')===(fid||'')).sort((a,b)=>(a.order??0)-(b.order??0));
const sortedFolders = () => S.folders.slice().sort((a,b)=>(a.order??0)-(b.order??0));
/* A Gantt chart's tasks live in `tasks` like Kanban tasks, but their boardId is a Gantt section (an item of type 'gsection'). Everything that counts or lists Kanban tasks must skip them. */
const isGanttTask = t => itemById(t.boardId)?.type==='gsection';
const kanbans = () => S.items.filter(i=>i.type==='stack');                       // every stack, across all Kanbans
const stacksOf = kid => S.items.filter(i=>i.type==='stack' && i.parent===kid).sort((a,b)=>(a.order??0)-(b.order??0)||(a.name||'').localeCompare(b.name||''));
const sectionsOf = gid => S.items.filter(i=>i.type==='gsection' && i.parent===gid).sort((a,b)=>(a.order??0)-(b.order??0)||(a.name||'').localeCompare(b.name||''));
const blocksOf = pid => S.items.filter(i=>i.parent===pid && i.type!=='stack' && i.type!=='gsection').sort((a,b)=>(a.order??0)-(b.order??0));

/* ---------- store: the only code that knows about the database.
   Swap this object for a PocketBase version later; the rest of the app stays the same. ---------- */
const Store = {
  db:null, chains:{},
  async connect(){
    if(window.LO_MODE==='firebase'){ this.db = await FireDB.connect(); this.fire = !!this.db; return !!this.db; }   // GitHub Pages: your own encrypted Firebase
    if(window.LO_MODE==='demo' || !window.claude || typeof window.claude.use!=='function'){ this.db = DemoDB(); this.demo = true; return true; }
    this.db = await window.claude.use('db'); return !!this.db;
  },
  watch(col, onData, onErr){ return this.db.collection(col).onSnapshot(s => onData(s.docs.map(d=>({...d.data(), id:d.id})), s.metadata?.fromCache), onErr); },
  watchDoc(path, onData, onErr){ return this.db.doc(path).onSnapshot(s => onData(s.exists ? s.data() : null), onErr); },
  /* returns a promise that resolves true once the write succeeded, false when it failed (and onFail rolled it back); it never rejects */
  run(path, fn, onFail){
    if(!this.db){ toast('Not connected, so this change was not saved.', null, true); onFail&&onFail(); render(); return Promise.resolve(false); }
    const prev = this.chains[path] || Promise.resolve();
    const next = prev.then(() => fn(this.db.doc(path))).then(() => true).catch(e => {
      console.warn(e);
      if(onFail){ onFail(); render(true); refreshOverlays(); }
      toast(e && e.code==='quota_exceeded' ? 'Storage is full. Delete some items, then try again.' : (onFail ? 'Couldn’t save that change, so it was undone. Check your connection.' : 'Couldn’t save that change. Check your connection.'), null, true);
      return false;
    });
    this.chains[path] = next; return next;
  },
};
const STAMPED = new Set(['items','tasks','rows','folders']);
/* local-first writes with rollback */
function docSet(col, data){
  const arr = S[col]; const i = arr.findIndex(x=>x.id===data.id); const prev = i>-1 ? clone(arr[i]) : null;
  if(i>-1) arr[i]=data; else arr.push(data);
  const {id, ...body} = data;
  return Store.run(col+'/'+id, r=>r.set(body), () => { const j=S[col].findIndex(x=>x.id===id); if(prev){ if(j>-1) S[col][j]=prev; } else if(j>-1) S[col].splice(j,1); });
}
function docPatch(col, id, patch){
  const x = S[col].find(y=>y.id===id); if(!x) return Promise.resolve(false);
  if(STAMPED.has(col) && !('updated' in patch)) patch.updated = nowIso();
  const before = {}; Object.keys(patch).forEach(k=>before[k] = x[k]===undefined ? '' : clone(x[k]));
  Object.assign(x, patch);
  return Store.run(col+'/'+id, r=>r.update(patch), () => { const y=S[col].find(z=>z.id===id); if(y) Object.assign(y, before); });
}
function docDel(col, id){
  const i = S[col].findIndex(x=>x.id===id); if(i<0) return; const snap = S[col][i]; S[col].splice(i,1);
  Store.run(col+'/'+id, r=>r.delete(), () => { if(!S[col].find(x=>x.id===id)) S[col].push(snap); });
  return snap;
}
const touchItem = id => { const it=itemById(id); if(it) docPatch('items', id, {updated:nowIso()}); };

/* ---------- toast with optional Undo ---------- */
let toastT;
/* Undo history: every change offered with an Undo button (plus a few quiet ones, like reordering a card) can be
   undone with Ctrl+Z / Cmd+Z, newest first, until the page reloads. Text fields keep their own typing undo. */
const UNDO = [];
function pushUndo(msg, fn){ const e = {msg, fn}; UNDO.push(e); if(UNDO.length > 40) UNDO.shift(); syncUndo(); return e; }
function runUndo(e){ const i = UNDO.indexOf(e); if(i < 0) return false; UNDO.splice(i, 1); try{ e.fn(); } finally { render(true); refreshOverlays(); syncUndo(); } return true; }
/* undo the newest change: Ctrl+Z / Cmd+Z on a computer, the ↶ button in the phone dock */
function undoLast(){ const last = UNDO[UNDO.length - 1]; if(!last) return toast('Nothing to undo'); runUndo(last); toast('Undone: ' + last.msg.replace(/[.…]$/, '')); }
function syncUndo(){ const b = $('#dkUndo'); if(!b) return; const last = UNDO[UNDO.length - 1];
  b.hidden = !last; b.setAttribute('aria-label', last ? 'Undo: ' + last.msg.replace(/[.…]$/, '') : 'Undo'); b.title = b.getAttribute('aria-label'); }
document.addEventListener('keydown', e => {
  if(!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase()!=='z' || e.defaultPrevented) return;
  const a = document.activeElement; if(a && (a.matches('input,textarea,select') || a.isContentEditable)) return;
  if(S.dragging) return;
  e.preventDefault(); undoLast();
});
function toast(msg, undo, bad, act){
  const t = $('#toast'); t.innerHTML = '';
  const s = document.createElement('span'); s.textContent = msg; t.appendChild(s);
  if(act){ const b=document.createElement('button'); b.type='button'; b.textContent=act.label; b.onclick=()=>{ t.classList.remove('show'); clearTimeout(toastT); act.fn(); }; t.appendChild(b); }   // optional second action, e.g. Open
  if(undo){ const en = pushUndo(msg, undo); const b=document.createElement('button'); b.type='button'; b.textContent='Undo'; b.title = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Undo (⌘Z)' : 'Undo (Ctrl+Z)'; b.onclick=()=>{ t.classList.remove('show'); clearTimeout(toastT); runUndo(en); }; t.appendChild(b); }
  t.classList.toggle('has-action', !!(undo||act)); t.classList.toggle('bad', !!bad); t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(()=>t.classList.remove('show'), (undo||act) ? 6000 : 2800);
}

/* ---------- focus helpers: survive re-renders ---------- */
const KEY_ATTRS = ['data-pay','data-active','data-upd','data-period','data-b','data-k','data-yr','data-edit','data-act','data-tick','data-pin','data-mv','data-cbox','data-ci','data-ct','data-cw','data-cf','data-cm','data-add','data-open','data-go','data-quick','data-sort','data-mode','data-fb','data-year','data-p','data-due','data-id','data-fid','data-row','data-field','data-ck','data-seg'];
function focusKey(el){
  if(!el || el===document.body || el===document.documentElement) return null;
  const own = e => { if(e.id) return '#'+CSS.escape(e.id); const parts=KEY_ATTRS.filter(a=>e.hasAttribute(a)).map(a=>`[${a}="${CSS.escape(e.getAttribute(a))}"]`); return parts.length ? e.tagName.toLowerCase()+parts.join('') : null; };
  const scope = el.closest('[data-key]');
  const o = own(el);
  if(scope && scope!==el) return o ? `[data-key="${CSS.escape(scope.dataset.key)}"] ${o}` : null;
  return o;
}
function restoreFocus(key, root=document){ if(!key) return false; try{ const el=root.querySelector(key); if(el && el!==document.activeElement){ el.focus({preventScroll:true}); return true; } }catch(e){} return false; }

/* ---------- overlays: menus, dialogs ---------- */
let menuEl=null, menuAnchor=null;
function closeMenu(refocus){
  if(!menuEl) return; menuEl.remove(); menuEl=null; $('#side').classList.remove('peek');
  document.removeEventListener('pointerdown', outsideMenu, true);
  menuAnchor?.setAttribute('aria-expanded','false');
  if(refocus && menuAnchor?.isConnected) menuAnchor.focus({preventScroll:true});
  menuAnchor=null;
}
function outsideMenu(e){ if(menuEl && !menuEl.contains(e.target) && e.target.closest('[aria-haspopup]')!==menuAnchor) closeMenu(false); }
/* items: {label, value, checked?, dot?, kbd?, danger?} | {sep:true} | {head:'text'} */
/* A right-click menu opens at the cursor; ⋯ buttons, double-tap and keyboard menus stay anchored to their element */
let ctxPt = null;
document.addEventListener('pointerdown', e => { if(e.button===2 && e.pointerType==='mouse') ctxPt = {x:e.clientX, y:e.clientY, t:performance.now()}; }, true);
function openMenu(anchor, items, onPick, label, cls=''){
  if(menuEl && menuAnchor===anchor){ closeMenu(true); return; }
  closeMenu(false);
  const m = document.createElement('div'); m.className='menu '+cls; m.setAttribute('role','menu'); m.setAttribute('aria-label', label||'Menu');
  m.innerHTML = items.map((it,i)=> it.sep ? '<div class="menu-sep" role="separator"></div>' : it.head ? `<div class="menu-h" role="presentation">${esc(it.head)}</div>` :
    `<button role="${it.checked!==undefined?'menuitemradio':'menuitem'}" ${it.checked!==undefined?`aria-checked="${!!it.checked}"`:''} data-i="${i}" tabindex="-1" class="${it.danger?'danger':''}" ${it.disabled?'disabled':''}>`+
    `${it.checked!==undefined?`<span class="mk" aria-hidden="true">${it.checked?ICON.check:''}</span>`:''}${it.dot?`<span class="dot" style="--oc:${it.dot}"></span>`:''}${it.html ? `<span class="mi" ${it.label?`aria-label="${esc(it.label)}" title="${esc(it.label)}"`:''}>${it.html}</span>` : `<span>${esc(it.label)}</span>`}${it.kbd?`<span class="kbd" aria-hidden="true">${esc(it.kbd)}</span>`:''}</button>`).join('');
  document.body.appendChild(m); menuEl=m; menuAnchor=anchor; if(anchor.closest?.('#side')) $('#side').classList.add('peek'); anchor.setAttribute('aria-expanded','true');
  const w=m.offsetWidth, h=m.offsetHeight;
  const pt = ctxPt && performance.now()-ctxPt.t < 1000 ? ctxPt : null; ctxPt = null;
  const r = pt ? {left:pt.x, right:pt.x, top:pt.y, bottom:pt.y-6} : anchor.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(r.left, innerWidth-w-8))+'px';
  m.style.top = (r.bottom+6+h > innerHeight-8 ? Math.max(8, r.top-h-6) : r.bottom+6)+'px';
  const btns = $$('button', m);
  (btns.find(b=>b.getAttribute('aria-checked')==='true') || btns[0])?.focus();
  m.addEventListener('click', e => { const b=e.target.closest('button'); if(!b) return; const it=items[+b.dataset.i]; closeMenu(true); onPick(it.value, it); });
  m.addEventListener('keydown', e => {
    const i = btns.indexOf(document.activeElement);
    if(e.key==='ArrowDown'){e.preventDefault(); btns[(i+1)%btns.length].focus()}
    else if(e.key==='ArrowUp'){e.preventDefault(); btns[(i-1+btns.length)%btns.length].focus()}
    else if(e.key==='Home'){e.preventDefault(); btns[0].focus()}
    else if(e.key==='End'){e.preventDefault(); btns[btns.length-1].focus()}
    else if(e.key==='Escape'){e.preventDefault(); e.stopPropagation(); closeMenu(true)}
    else if(e.key==='Tab'){e.preventDefault(); closeMenu(true)}
  });
  setTimeout(()=>document.addEventListener('pointerdown', outsideMenu, true));
}
const modal = () => $('#modal');
const modalOpen = () => modal().classList.contains('show');
let modalOpener = null;
/* While a task window or dialog is open the page behind is pinned in place. Otherwise iPhone Safari scrolls the page
   to make room for the keyboard, and taps afterwards land on the wrong spot. */
function lockPage(on){
  const b = document.body, locked = b.classList.contains('page-locked');
  if(on && !locked){ lockPage.y = Math.max(0, window.scrollY); b.style.top = `-${lockPage.y}px`; b.classList.add('page-locked'); }
  else if(!on && locked){ b.classList.remove('page-locked'); b.style.top = ''; window.scrollTo(0, lockPage.y||0); }
}
/* when the keyboard closes, put the visual viewport back where Safari's hit-testing expects it */
/* iPhone keyboard: keep the task window above it, and once it closes put the view back where taps expect it. */
(() => { const vv = window.visualViewport; if(!vv) return; let lastFocusOut = 0;
  document.addEventListener('focusout', () => { lastFocusOut = Date.now(); });
  const fit = () => {
    /* new-task sheet: stays bottom-anchored, lifted by the keyboard's height (visual viewport), never above the top of what is visible */
    const ns = $('#nsheet');
    if(ns){ if(ns.classList.contains('show') && vv.scale <= 1.01){ let k = Math.max(0, innerHeight - vv.height - vv.offsetTop); if(k < 80) k = 0;
        ns.style.bottom = k ? `${k + 8}px` : ''; ns.style.maxHeight = k ? `${vv.height - 16}px` : ''; }
      else { ns.style.bottom = ns.style.maxHeight = ''; } }
    const sh = $('#sheet'); if(!sh || !matchMedia('(max-width:760px)').matches) return;
    if(!sh.classList.contains('show')){ sh.style.top = sh.style.maxHeight = ''; return; }
    if(vv.scale > 1.01) return;                                         // pinch zoom, not a keyboard
    let kb = Math.max(0, innerHeight - vv.height - vv.offsetTop); if(kb < 80) kb = 0;   // keyboard height; ignore toolbar wobble
    sh.style.top = kb ? `${vv.offsetTop + 8}px` : ''; sh.style.maxHeight = kb ? `${vv.height - 16}px` : '';
    if(kb) setTimeout(() => { const a = document.activeElement; if(a && sh.contains(a) && a.matches('input,textarea')) a.scrollIntoView({block:'nearest'}); }, 60);   // keep the field you are typing in on screen
    clearTimeout(fit.t1); clearTimeout(fit.t2);
    if(!kb && vv.offsetTop > 0){ const back = () => { if(vv.offsetTop > 0) window.scrollTo(0, 0); }; fit.t1 = setTimeout(back, 100); fit.t2 = setTimeout(back, 350); }
  };
  vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
  window.__recentFocusOut = () => Date.now() - lastFocusOut < 700;
})();
function setBackgroundInert(){
  const newShown = $('#nsheet').classList.contains('show');
  const taskShown = $('#sheet').classList.contains('show') || (!!window.__sheetOpen && !newShown);
  const sheetOpen = taskShown || newShown;
  $('.shell').inert = sheetOpen || modalOpen();
  $('#sheet').inert = !taskShown || modalOpen();
  $('#nsheet').inert = !newShown || modalOpen();
  modal().inert = !modalOpen();
  lockPage(sheetOpen || modalOpen());
  const scrim = $('#scrim');
  if(sheetOpen || modalOpen()){ scrim.hidden=false; requestAnimationFrame(()=>scrim.classList.add('show')); }
  else { scrim.classList.remove('show'); setTimeout(()=>{ if(!modalOpen() && !window.__sheetOpen) scrim.hidden=true; }, 220); }
}
function openModal(html, {opener, wide}={}){
  document.body.classList.remove('side-open');
  if(!modalOpen()) modalOpener = opener || document.activeElement;
  const m = modal(); m.innerHTML = html; m.classList.toggle('wide', !!wide);
  m.oninput = m.onchange = m.onkeydown = m.onclick = null;
  m.classList.add('show'); setBackgroundInert();
  requestAnimationFrame(()=>{ if(!m.contains(document.activeElement)) (m.querySelector('[autofocus]') || m.querySelector('input,button'))?.focus(); });
  return m;
}
/* Tab stays inside an open dialog (first <-> last) */
modal().addEventListener('keydown', e => {
  if(e.key!=='Tab' || !modalOpen()) return;
  const f = $$('button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])', modal()).filter(x => x.offsetParent !== null);
  if(!f.length) return;
  const first = f[0], last = f[f.length-1];
  if(e.shiftKey && (document.activeElement===first || !modal().contains(document.activeElement))){ e.preventDefault(); last.focus(); }
  else if(!e.shiftKey && (document.activeElement===last || !modal().contains(document.activeElement))){ e.preventDefault(); first.focus(); }
});
function closeModal(){
  if(!modalOpen()) return;
  modal().classList.remove('show'); setBackgroundInert();
  const o = modalOpener; modalOpener = null;
  if(o?.isConnected && !o.closest('[inert]')) o.focus({preventScroll:true});
}
function confirmModal({title, body, action='Delete', danger=true, opener}){
  return new Promise(res => {
    const m = openModal(`<h2 id="mTitle">${esc(title)}</h2>${body?`<p class="note">${body}</p>`:''}<div class="row-end"><button class="btn" data-x="no">Cancel</button><button class="pill ${danger?'danger':''}" data-x="yes" autofocus>${esc(action)}</button></div>`, {opener});
    m.onclick = e => { const b=e.target.closest('[data-x]'); if(!b) return; closeModal(); res(b.dataset.x==='yes'); };
    m.onkeydown = e => { if(e.key==='Escape'){ res(false); } };
  });
}
function promptModal({title, label, value='', action='Save', placeholder='', opener}){
  return new Promise(res => {
    const m = openModal(`<h2 id="mTitle">${esc(title)}</h2><label class="field"><span class="lbl">${esc(label)}</span><input class="txt-in" id="pIn" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="60" autofocus></label><div class="row-end"><button class="btn" data-x="no">Cancel</button><button class="pill" data-x="yes">${esc(action)}</button></div>`, {opener});
    const done = ok => { const v=$('#pIn').value.trim(); if(ok && !v){ $('#pIn').focus(); return; } closeModal(); res(ok ? v : null); };
    m.onclick = e => { const b=e.target.closest('[data-x]'); if(b) done(b.dataset.x==='yes'); };
    m.onkeydown = e => { if(e.key==='Enter' && e.target.id==='pIn'){ e.preventDefault(); done(true); } if(e.key==='Escape') res(null); };
  });
}
function refreshOverlays(){ if(window.__sheetOpen && TYPE_VIEWS.gantt?.sheetOpen()) TYPE_VIEWS.gantt.refreshSheet(); else if(window.__sheetOpen && TYPE_VIEWS.kanban?.refreshSheet) TYPE_VIEWS.kanban.refreshSheet(); }
/* the task window is shared: a Gantt task's panel or a Kanban card's */
function closeAnySheet(silent){ if(TYPE_VIEWS.gantt?.sheetOpen()) TYPE_VIEWS.gantt.closeSheet(silent); else TYPE_VIEWS.kanban.closeSheet(silent); }

/* ---------- routing ---------- */
function parseHash(){
  const h = location.hash.slice(1);
  if(h.startsWith('i-')) return {v:'item', id:h.slice(2)};
  if(['tasks','archive','home'].includes(h)) return {v:h, id:null};
  return {v:'home', id:null};
}
function go(hash){
  if(location.hash === '#'+hash){ S.route = parseHash(); render(true); return; }
  location.hash = hash;
}
window.addEventListener('hashchange', () => {
  S.route = parseHash(); S.q=''; const si=$('#q'); if(si) si.value='';
  document.body.classList.remove('side-open');
  if(window.__sheetOpen) closeAnySheet(true);
  render(true); $('#content').scrollTop=0; window.scrollTo({top:0});
});

/* ---------- render ---------- */
let contentPending = false;
function isEditing(){ const a=document.activeElement; return !!a && $('#content').contains(a) && a.matches('input:not([type=checkbox]):not([type=date]),textarea,[contenteditable="true"],[contenteditable="plaintext-only"]'); }
/* One click moves editing from one field to the next. Leaving a field (its blur/change on mousedown) saves and asks for a
   redraw; while the button is still down that redraw waits until the click has landed, so the field under the pointer is
   still the one the click reaches (otherwise the redraw swaps it out and the first click only ends the old edit). */
let ptrHold = 0;
document.addEventListener('pointerdown', e => { if(e.button===0) ptrHold = performance.now(); }, true);
const ptrRelease = () => { if(!ptrHold) return; ptrHold = 0; if(contentPending) setTimeout(() => { if(contentPending && !ptrHold) render(); }, 0); };   // after the click: a plain render waits again if the click started a new edit
let ptrT = 0;
['click','pointercancel','dragstart'].forEach(t => document.addEventListener(t, () => { clearTimeout(ptrT); ptrRelease(); }, true));
/* mouse: release on button up (drags end there); touch: the field change happens later, with the tap's click, so wait for it */
document.addEventListener('pointerup', e => { clearTimeout(ptrT); if(e.pointerType==='mouse') ptrRelease(); else ptrT = setTimeout(ptrRelease, 600); }, true);
window.addEventListener('blur', ptrRelease);
/* No stray text cursor: a click on plain text or empty space leaves a collapsed selection there, which browsers with caret
   browsing on (F7 in Chrome/Edge) draw as a blinking caret, e.g. just after the item title in the header card. A caret
   belongs only in a field you are typing in, so drop any collapsed selection outside one. */
function clearStrayCaret(){
  const s = getSelection(); if(!s || !s.rangeCount || !s.isCollapsed) return;
  const a = document.activeElement; if(a && (a.matches('input,textarea,select') || a.isContentEditable)) return;
  const n = s.anchorNode, el = n && (n.nodeType===1 ? n : n.parentElement); if(el?.closest?.('[contenteditable]:not([contenteditable="false"])')) return;
  s.removeAllRanges();
}
['pointerup','focusout'].forEach(t => document.addEventListener(t, () => setTimeout(clearStrayCaret, 0), true));
/* a drag that never finished (its list was redrawn, or the pointer was lost) must not hold back redraws for good */
const dragLive = () => !!(window.Sortable && Sortable.dragged) || document.body.matches('.gc-dragging,.gc-linking,.gt-dragging');
function staleDrag(){ if(!S.dragging || dragLive()) return false; S.dragging = false; document.body.classList.remove('is-dragging', 'nav-dragging'); return true; }
setInterval(() => { staleDrag(); if(contentPending && !S.dragging && !S.rendering && !(ptrHold && performance.now() - ptrHold < 4000) && !isEditing()) render(); }, 1000);
function render(force){
  renderSide(); renderBar(); renderDock(); syncSideRes();
  if(S.dragging && !(force && staleDrag())){ contentPending=true; return; }
  if(ptrHold && performance.now()-ptrHold < 4000){ contentPending=true; return; }
  if(!force && isEditing()){ contentPending=true; return; }
  if(S.rendering){ contentPending=true; return; }
  contentPending=false;
  const fk = (!modalOpen() && !window.__sheetOpen && !menuEl) ? focusKey(document.activeElement) : null;
  const c = $('#content'); const hs = $$('[data-hs]', c).map(el=>[el.dataset.hs, el.scrollLeft]); const wy = window.scrollY, cy = c.scrollTop;
  S.rendering = true; try{ renderContent(); } finally { S.rendering = false; }
  fitTitle();
  for(const [k,x] of hs){ const el = c.querySelector(`[data-hs="${CSS.escape(k)}"]`); if(el && x) el.scrollLeft = x; }
  if(c.scrollTop!==cy) c.scrollTop = cy; if(window.scrollY!==wy) window.scrollTo(0, wy);
  if(fk && $('#content').contains(document.activeElement)===false) restoreFocus(fk, $('#content'));
}
$('#content').addEventListener('focusout', () => setTimeout(()=>{ if(contentPending && !isEditing() && !S.dragging) render(true); }, 160));

function currentItem(){ return S.route.v==='item' ? itemById(S.route.id) : null; }
/* old links: #tasks / #archive open the first Kanban; a stack or a block opens the item it belongs to */
function resolveRoute(){
  if(!S.loaded.items) return false;
  if(S.route.v==='tasks' || S.route.v==='archive'){ const k = itemsOf(i=>i.type==='kanban')[0]; if(k){ S.tasksView.mode = S.route.v==='archive' ? 'archive' : S.tasksView.mode==='archive' ? 'board' : S.tasksView.mode; location.replace('#i-'+k.id); S.route={v:'item', id:k.id}; return false; } }
  const it = currentItem(); if(it?.parent){ location.replace('#i-'+it.parent); S.route={v:'item', id:it.parent}; }
  return false;
}
/* Kanbans (categories) all share one standard colour; other item types keep their type colour. */
function itemColor(it){ return 'var(--icon)'; }   // every icon is one neutral colour

/* ----- sidebar ----- */
let navSortables = [];
function navItemHTML(it){
  const cur = S.route.v==='item' && S.route.id===it.id && !S.q;
  let ct = '';
  if(it.type==='kanban'){ const ids = stacksOf(it.id).map(s=>s.id); ct = S.tasks.filter(t=>ids.includes(t.boardId) && !['done','backburner'].includes(t.col)).length || ''; }
  else if(it.type==='bills') ct = TYPE_VIEWS.bills.pending(it, 30).length || '';
  else if(it.type==='gantt') ct = TYPE_VIEWS.gantt.openCount(it) || '';
  else if(it.type==='meal') ct = TYPE_VIEWS.meal.openCount(it) || '';   // reservations you can book now
  return `<a class="nav-item" draggable="false" href="#i-${esc(it.id)}" data-id="${esc(it.id)}" ${cur?'aria-current="page"':''} style="--c:${itemColor(it)}"><span class="ti" aria-hidden="true">${ICON[it.type]}</span><span class="nm">${esc(it.name||'Untitled')}</span>${ct!==''?`<span class="ct" aria-label="${esc(String(ct))}">${ct}</span>`:''}${TOUCH&&cur?`<button class="icon-btn mini nav-more" data-act="item-menu" data-iid="${esc(it.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(it.name)} options">${ICON.more}</button>`:''}</a>`;
}
/* Sidebar: Home · custom items (Kanbans, Bills, Trackers; drag to reorder) · folders of Pages (drag folders, and
   drag pages within or between folders) · unfiled Pages. Right-click an item or folder for its options. */
const TYPE_GROUP = {kanban:'custom', bills:'custom', tracker:'custom', gantt:'custom', meal:'custom', page:'page'};
const byOrder = (a,b) => (a.order??0)-(b.order??0) || (a.name||'').localeCompare(b.name||'');
const itemsOf = (pred) => S.items.filter(i=>isTop(i) && pred(i)).sort(byOrder);
function renderSide(){
  const el = $('#nav');
  const navLink = (v,l,ic) => `<a class="nav-item" href="#${v}" ${S.route.v===v&&!S.q?'aria-current="page"':''}><span class="ti plain" aria-hidden="true">${ic}</span><span class="nm">${l}</span></a>`;
  const navable = i => !!TYPE_GROUP[i.type];
  const inFolder = fid => itemsOf(i=>navable(i) && (i.folderId||'')===fid);
  const root = itemsOf(i=>navable(i) && (!i.folderId || !folderById(i.folderId)));
  let html = `<div class="nav-group"><div class="nav-lbl" id="navMain">Main</div>${navLink('home','Home',ICON.home)}</div>`;
  /* items without a folder first, then the folders; drag anything anywhere */
  html += `<div class="nav-group nav-root"><div class="nav-list" data-list="items" data-fid="">${root.map(navItemHTML).join('')}<div class="nav-empty nav-drop-root">Drop here for no folder</div></div></div>`;
  html += `<div class="nav-folders">${sortedFolders().map(f=>{ const open=!S.collapsed.has(f.id); const its=inFolder(f.id);
    return `<div class="nav-group nav-folder" data-fid="${esc(f.id)}" data-key="f-${esc(f.id)}"><div class="nav-h" data-folder="${esc(f.id)}"><button class="fold" data-act="fold" data-fid="${esc(f.id)}" aria-expanded="${open}">${ICON.chevD}<span>${esc(f.name)}</span></button>${TOUCH?`<button class="icon-btn mini" data-act="folder-menu" data-fid="${esc(f.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(f.name)} options">${ICON.more}</button>`:''}</div>
      <div class="nav-list" data-list="items" data-fid="${esc(f.id)}" ${open?'':'hidden'}>${its.map(navItemHTML).join('')}<div class="nav-empty">Drag items here</div></div></div>`; }).join('')}</div>`;
  html += `<div class="side-foot"><div class="nav-lbl">Create</div><button class="nav-item" data-act="new-item"><span class="ti plain" aria-hidden="true">${ICON.plus}</span><span class="nm">New item</span>${TOUCH?'':'<kbd aria-hidden="true">N</kbd>'}</button><button class="nav-item" data-act="new-folder"><span class="ti plain" aria-hidden="true">${ICON.plus}</span><span class="nm">New folder</span></button></div>`;
  const fk = el.contains(document.activeElement) ? focusKey(document.activeElement) : null;
  navSortables.forEach(s=>s.destroy()); navSortables=[];
  el.innerHTML = html;
  const opts = {animation:RM?0:150, delay:250, delayOnTouchOnly:true, fallbackTolerance:4, ghostClass:'ghost', onStart(e){ S.dragging=true; document.body.classList.add('nav-dragging');
      /* hold every list's height while dragging: the item's old spot keeps its space, and every other list has room for it,
         so nothing below jumps as the item crosses between folders */
      if(e.item.classList.contains('nav-item')){ const rh = e.item.offsetHeight + 2;
        $$('#nav .nav-list').forEach(l => { if(l.hidden) return; const h = l.offsetHeight; l.style.minHeight = (l===e.from ? h : Math.max(h + rh, 36)) + 'px'; }); } },
    onEnd(){ S.dragging=false; document.body.classList.remove('nav-dragging'); $$('#nav .nav-list').forEach(l => l.style.minHeight=''); saveNavOrder(); render(true); }};
  $$('.nav-list', el).forEach(list => navSortables.push(Sortable.create(list, {...opts, group:'nav-'+list.dataset.list, draggable:'.nav-item'})));
  const fl = $('.nav-folders', el); if(fl) navSortables.push(Sortable.create(fl, {...opts, draggable:'.nav-folder', handle:'.nav-h'}));
  if(fk) restoreFocus(fk, el);
}
function saveNavOrder(){
  $$('#nav .nav-list').forEach(list => {
    const fid = list.dataset.fid;
    $$('.nav-item[data-id]', list).forEach((a,i) => { const it=itemById(a.dataset.id); if(!it) return; const p = {};
      if(it.order!==i) p.order = i; if(fid!==undefined && (it.folderId||'')!==fid) p.folderId = fid;
      if(Object.keys(p).length) docPatch('items', it.id, {...p, updated:it.updated||nowIso()}); });
  });
  $$('#nav .nav-folder').forEach((g,i) => { const f=folderById(g.dataset.fid); if(f && f.order!==i) docPatch('folders', f.id, {order:i}); });
}
/* right-click (or the ••• on touch) */
/* send buttons (beside add boxes) keep the keyboard up: the box doesn't lose focus when the button is pressed */
document.addEventListener('pointerdown', e => { if(e.target.closest?.('.send-btn')){ window.__sendPress = Date.now(); e.preventDefault(); } }, true);
/* phone filter panel: tapping anywhere else closes it */
document.addEventListener('click', e => { if(!S.filtersOpen || e.target.closest?.('#kbFilters, [data-act="filters"], .menu')) return; S.filtersOpen=false; $('#kbFilters')?.classList.remove('open'); $('[data-act="filters"]')?.setAttribute('aria-expanded','false'); }, true);
/* a menu opened at the pointer (right-click) */
const pointAnchor = e => ({getBoundingClientRect:()=>({left:e.clientX, right:e.clientX, top:e.clientY, bottom:e.clientY, width:0, height:0}), setAttribute(){}, focus(){}});
function navContextMenu(e){
  const a = e.target.closest('.nav-item[data-id]'), h = e.target.closest('.nav-h[data-folder]');
  if(!a && !h) return;
  e.preventDefault();
  const at = pointAnchor(e);
  if(a) itemMenu(at, itemById(a.dataset.id)); else folderMenu(at, h.dataset.folder);
  if(menuEl) $('#side').classList.add('peek');   // the auto-hiding sidebar stays open while its menu is up
}
$('#side').addEventListener('contextmenu', navContextMenu);
/* Delete (or ⌘⌫ on a Mac) on a focused menu item deletes it, after the usual confirmation and with Undo */
$('#side').addEventListener('keydown', e => {
  const a = e.target.closest?.('.nav-item[data-id]'); if(!a) return;
  if(e.key==='Delete' || (e.key==='Backspace' && (e.metaKey || e.ctrlKey))){ const it = itemById(a.dataset.id); if(it){ e.preventDefault(); deleteItem(it, a); } }
});

/* ----- top bar ----- */
function renderBar(){
  const it = currentItem(); const f = it && folderById(it.folderId);
}

/* ----- phone dock: ☰ always; Filter and + New task only on Kanban pages (CSS shows the dock on phones only) ----- */
const TILE_PALS = [['lav','Lavender'],['blue','Sky'],['coral','Coral'],['pink','Rose'],['peach','Peach'],['green','Mint']];   // colours offered for Gantt sections
function kbFilterCount(){ const V = S.tasksView; return (V.quick!=='open') + V.boards.size + (V.bb?1:0) + (V.og?1:0); }   // filters away from the defaults
function renderDock(){
  const it = currentItem(), onK = !!it && it.type==='kanban' && !S.q;
  const f = $('#dkFilter'), n = $('#dkNew'); if(!f || !n) return;
  f.hidden = n.hidden = !onK;
  if(!onK) return;
  const nf = kbFilterCount();
  f.innerHTML = `${ICON.filter}<span class="sr-only">Filter</span>${nf?`<b class="nf" aria-hidden="true">${nf}</b>`:''}`;
  f.setAttribute('aria-label', `Filter${nf?` (${nf} on)`:''}`);
  f.setAttribute('aria-expanded', String(!!S.filtersOpen));
  if(!n.firstChild) n.innerHTML = `<i class="orb" aria-hidden="true">${ICON.plus}</i><span>New task</span>`;
}

/* ----- content ----- */
function renderContent(){
  const c = $('#content');
  if(!S.loaded.items){ c.innerHTML = `<div class="wrap"><div class="empty-state">Loading your organiser…</div></div>`; return; }
  if(S.q) return renderSearch(c);
  resolveRoute();
  if(S.route.v==='item'){
    const it = currentItem();
    if(!it){ c.innerHTML = `<div class="wrap"><div class="empty-state"><b>This item doesn’t exist any more</b>It may have been deleted. <a class="link" href="#home">Go to Home</a></div></div>`; return; }
    const V = TYPE_VIEWS[it.type];
    document.documentElement.style.setProperty('--board', itemColor(it));
    c.innerHTML = `<div class="wrap ${V.wide?'wide':V.narrow?'narrow':''}" data-key="item-${esc(it.id)}">${headHTML(it)}<div id="tv"></div></div>`;
    V.render(it, $('#tv'));
    if(S.pendingFocus===it.id){ S.pendingFocus=null; requestAnimationFrame(()=>V.focusStart?.(it)); }
    return;
  }
  document.documentElement.style.setProperty('--board', '#0071e3');
  renderHome(c);
}
/* The item title field is only as wide as its text (plus room to type), not the full width */
function fitTitle(el = $('#itemTitle')){
  if(!el) return;
  /* measure a hidden copy of the text in the field's own font, so the box always fits the real text (and the caret stays inside it) */
  const m = fitTitle.m || (fitTitle.m = Object.assign(document.createElement('span'), {className:'title-measure'}));
  const cs = getComputedStyle(el);
  for(const k of ['fontFamily','fontSize','fontWeight','fontStyle','letterSpacing','fontFeatureSettings','fontVariationSettings']) m.style[k] = cs[k];
  m.textContent = el.value || el.placeholder || ' ';
  (el.parentNode || document.body).appendChild(m);
  const w = m.getBoundingClientRect().width; m.remove();
  el.style.width = Math.ceil(w + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 3) + 'px';
}
const yearDate = iso => { const d=new Date(iso); return d.getDate()+' '+MON[d.getMonth()]+' '+d.getFullYear(); };   // 11 Nov 2026
/* Item header (beta.21): no banner, just the editable title with a quiet line under it (type icon, folder, edit date).
   The old per-item header colour (it.pal) is left in the data but no longer used. */
function headHTML(it){
  const f = folderById(it.folderId), tl = TYPES[it.type].label + (it.template ? ' (master list)' : '');
  return `<div class="ihead" data-hid="${esc(it.id)}"><input class="title-in" id="itemTitle" value="${esc(it.name||'')}" placeholder="Untitled" aria-label="${esc(TYPES[it.type].label)} name" maxlength="80">
    <p class="eyebrow"><span class="ih-ic" title="${esc(tl)}" aria-hidden="true">${ICON[it.type]}</span>${f?`<span class="eb-folder">${esc(f.name)}</span>`:''}${it.updated?`<span class="eb-date">Edited ${esc(shortDate(it.updated))}</span>`:''}</p></div>`;
}

/* ----- Home ----- */
function openTasks(){ return S.tasks.filter(t => { const b=itemById(t.boardId); return b && b.type!=='gsection' && !b.hidden && t.col!=='done' && t.col!=='backburner'; }); }   // Gantt tasks (boardId = a gsection) are not Kanban tasks
const QUICK = [
  {id:'open', label:'Open tasks', cap:'across all stacks', test:()=>true, c:'#007aff', ic:'list'},
  {id:'overdue', label:'Overdue', cap:'past their due date', test:t=>t.due && dayDiff(t.due)<0, c:'#ff3b30', ic:'bang'},
  {id:'week', label:'Due in 7 days', cap:'coming this week', test:t=>t.due && dayDiff(t.due)>=0 && dayDiff(t.due)<=7, c:'#30b0c7', ic:'cal'},
  {id:'waiting', label:'Flagged', cap:'waiting or blocked', test:t=>!!effFlag(t), c:'#ff9500', ic:'flag'},
];
const NB_DOT = '\u00a0·\u00a0';   // "Internet · House": the dot stays with both words, so a title never ends a line on a lone dot
function sparkPath(points, w, h, step){
  if(points.length<2) return '';
  const xs = points.map(p=>new Date(p.date).getTime()), ys = points.map(p=>Number(p.value));
  const x0=Math.min(...xs), x1=Math.max(...xs), y0=Math.min(...ys), y1=Math.max(...ys);
  const X = x => x1===x0 ? w : (x-x0)/(x1-x0)*w, Y = y => y1===y0 ? h/2 : h-2-(y-y0)/(y1-y0)*(h-4);
  let d = `M${X(xs[0]).toFixed(1)},${Y(ys[0]).toFixed(1)}`;
  for(let i=1;i<xs.length;i++){ if(step) d += `H${X(xs[i]).toFixed(1)}`; d += `${step?'V':'L'+X(xs[i]).toFixed(1)+','}${Y(ys[i]).toFixed(1)}`; }
  return d;
}
/* Home dashboard (1.0.1-beta.18). Colour carries meaning only: red = overdue/blocked, amber = due soon/waiting,
   green = complete, accent = today/in progress/interactive; everything else is grey. */
const daysText = n => n<0 ? plural(-n,'day')+' overdue' : n===0 ? 'Today' : n===1 ? 'Tomorrow' : 'in '+n+' days';
const urgCls = (n, soon=7) => n<0 ? 'is-over' : n<=soon ? 'is-soon' : '';
const shortDay = s => { const d=new Date(s+'T00:00:00'); return DAY[d.getDay()].slice(0,3)+' '+d.getDate()+' '+MON[d.getMonth()]; };
/* Collection rows whose date field has "Show on Home" ticked (unticked rows, from a week ago to HOME_DAYS ahead) */
function homeDates(){
  const out = [];
  for(const it of S.items.filter(i=>i.type==='collection')){
    const dateFields = (it.fields||[]).filter(f=>f.type==='date' && f.home);
    if(!dateFields.length) continue;
    const boxFields = (it.fields||[]).filter(f=>f.type==='checkbox'), titleField = (it.fields||[]).find(f=>f.type==='text');
    for(const r of S.rows.filter(r=>r.itemId===it.id)){
      if(boxFields.some(f=>r.values?.[f.id])) continue;     // ticked (e.g. Used) rows drop off Home
      for(const f of dateFields){ const v=r.values?.[f.id]; if(v && dayDiff(v)<=HOME_DAYS && dayDiff(v)>=-7) out.push({kind:'row', date:v, n:dayDiff(v), title:(titleField&&r.values?.[titleField.id])||'Untitled', what:f.name, item:topOf(it), coll:it}); }
    }
  }
  return out;
}
const stackLabel = b => { const k = topOf(b); return itemsOf(i=>i.type==='kanban').length>1 && k && k!==b ? k.name+' › '+b.name : b?.name||''; };
function homeAgenda(){
  const rows = openTasks().filter(t=>t.due && dayDiff(t.due)<=TASK_DAYS).map(t=>({kind:'task', date:t.due, n:dayDiff(t.due), title:t.title||'Untitled', task:t, item:itemById(t.boardId)}))
    .concat(homeDates(), TYPE_VIEWS.meal.homeRows()).sort((a,b)=>a.date.localeCompare(b.date) || (a.kind==='task'?-1:1));
  const groups = [['over','Overdue',r=>r.n<0], ['today','Today',r=>r.n===0], ['week','Next 7 days',r=>r.n>0 && r.n<=7], ['later','Later',r=>r.n>7]];
  const row = r => { const f = r.kind==='task' && effFlag(r.task), fl = f && flagOf(f.flag);
    const right = r.n<0 ? daysText(r.n) : shortDay(r.date);
    const attrs = r.kind==='task' ? `type="button" data-open="task:${esc(r.task.id)}"` : `href="#i-${esc(r.item.id)}"`, tag = r.kind==='task' ? 'button' : 'a';
    return `<${tag} class="hrow" ${attrs}><span class="hr-t">${esc(r.title)}${fl?`<span class="hflag ${fl.id==='blocked'?'is-over':'is-soon'}">${esc(flagShort(fl))}${f.who?' · '+esc(f.who):''}</span>`:''}</span><span class="hr-m">${r.kind==='task'?esc(stackLabel(r.item)):esc(r.coll.name||r.item.name)+' · '+esc(r.what)}</span><span class="hr-r ${r.n<0?'is-over':''}">${esc(right)}</span></${tag}>`; };
  const gs = groups.map(([id,label,test])=>({id,label,list:rows.filter(test)})).filter(g=>g.list.length);
  return {count:rows.filter(r=>r.n<=7).length, html: gs.map(g=>`<div class="hgroup g-${g.id}" role="group" aria-label="${g.label}"><h3>${g.label}<span>${g.list.length}</span></h3>${g.list.map(row).join('')}</div>`).join('')};
}
function homeBills(items){
  const groups = items.map(it=>({it, list:TYPE_VIEWS.bills.upcoming(it)}));
  const all = groups.flatMap(g=>g.list), due30 = all.filter(u=>u.days<=30);
  const sum = due30.reduce((s,u)=>s+(Number(u.d.amount)||0), 0);
  const row = (u, it) => `<a class="brow ${urgCls(u.days)}" href="#i-${esc(it.id)}"><span class="hb-t">${esc(u.name)}</span><span class="hb-m">${u.money?`<span class="hb-ma">${esc(u.money)} · </span>`:''}${esc(u.period)}${u.d.inst?' · '+esc(u.d.inst):''}</span><span class="hb-a" aria-hidden="true">${esc(u.money||'—')}</span><span class="hb-d"><b>${u.days<0?-u.days:u.days===0?'Today':u.days===1?'Tomorrow':u.days}</b>${u.days<0||u.days>1?`<small>${u.days<0?(u.days===-1?'day overdue':'days overdue'):'days'}</small>`:''}<small class="hb-date">${esc(shortDay(u.d.date))}</small></span></a>`;
  const body = !all.length ? '' : groups.filter(g=>g.list.length).map(g=>`${items.length>1?`<h3 class="bgrp">${esc(g.it.name||'Bills')}</h3>`:''}${g.list.map(u=>row(u,g.it)).join('')}`).join('');
  return {all, due30, sum, body};
}
function homeBoards(){
  const ks = itemsOf(i=>i.type==='kanban'), compact = ks.length>2;
  const tally = ts => ({todo:ts.filter(t=>t.col==='todo'||t.col==='upcoming').length, doing:ts.filter(t=>t.col==='doing').length, ongoing:ts.filter(t=>t.col==='ongoing').length,
    over:ts.filter(t=>t.due && dayDiff(t.due)<0).length, flag:ts.filter(t=>effFlag(t)).length, n:ts.length});
  const live = S.tasks.filter(t=>t.col!=='done' && t.col!=='backburner');
  const bar = c => c.n ? `<span class="sbar" aria-hidden="true">${[['todo','s-todo'],['ongoing','s-on'],['doing','s-doing']].map(([k,cl])=>c[k]?`<i class="${cl}" style="flex:${c[k]}"></i>`:'').join('')}</span>` : `<span class="sbar is-empty" aria-hidden="true"></span>`;
  const nums = c => `<span class="snum"><b>${c.n}</b> open${c.over?` <em class="is-over">${c.over} overdue</em>`:''}${c.flag?` <em class="is-soon">${c.flag} flagged</em>`:''}</span>`;
  const sr = c => `${c.todo} to do, ${c.doing} in progress, ${c.ongoing} ongoing`;
  const line = (label, c, href) => `<a class="srow" href="${href}"><span class="hs-t">${esc(label)}</span>${bar(c)}${nums(c)}<span class="sr-only">${sr(c)}</span></a>`;
  if(!ks.length) return '';
  if(compact) return `<div class="srows">${ks.map(k=>{ const ids=new Set(stacksOf(k.id).map(b=>b.id)); return line(k.name||'Untitled', tally(live.filter(t=>ids.has(t.boardId))), '#i-'+esc(k.id)); }).join('')}</div>`;
  return ks.map(k=>{ const st = stacksOf(k.id);
    return `<div class="kblock">${ks.length>1?`<h3><a href="#i-${esc(k.id)}">${esc(k.name||'Untitled')}</a></h3>`:''}${st.length?`<div class="srows">${st.map(b=>line(b.name||'Untitled', tally(live.filter(t=>t.boardId===b.id)), '#i-'+esc(k.id))).join('')}</div>`:`<p class="hempty">No stacks yet. <a href="#i-${esc(k.id)}">Add one</a></p>`}</div>`; }).join('');
}
function homeProjects(){
  const gs = itemsOf(i=>i.type==='gantt'), compact = gs.length>2, t0 = today();
  const DAYMS = 864e5, dnum = s => new Date(s+'T00:00:00').getTime()/DAYMS;
  return gs.map(g=>{
    const secs = new Set(sectionsOf(g.id).map(s=>s.id)), ts = S.tasks.filter(t=>secs.has(t.boardId));
    const work = ts.filter(t=>!t.parentId && !t.milestone);
    const pct = work.length ? Math.round(work.reduce((s,t)=>s+(t.col==='done'?100:(+t.progress||0)),0)/work.length) : 0;
    const dates = ts.flatMap(t=>[t.start,t.due]).filter(Boolean).sort();
    const a = dates[0], b = dates[dates.length-1];
    const over = ts.filter(t=>t.col!=='done' && t.due && t.due<t0).length;
    const ms = ts.filter(t=>t.milestone && t.col!=='done' && t.due && t.due>=t0).sort(byDue)[0];
    const pos = a && b && b>a ? Math.max(0, Math.min(100, (dnum(t0)-dnum(a))/(dnum(b)-dnum(a))*100)) : null;
    const done = work.length && pct===100;
    const tl = a ? `<span class="ptrack" aria-hidden="true"><i class="pfill ${done?'is-done':''}" style="width:${pct}%"></i>${pos!==null && t0>=a && t0<=b?`<i class="ptoday" style="left:${pos.toFixed(1)}%"></i>`:''}</span>` : `<span class="ptrack" aria-hidden="true"></span>`;
    const meta = [a ? dateRange(a,b) : 'No dates yet', ms ? `Next milestone: ${esc(ms.title||'Untitled')}, ${daysText(dayDiff(ms.due)).toLowerCase()}` : ''].filter(Boolean);
    return `<a class="prow ${compact?'is-compact':''}" href="#i-${esc(g.id)}"><span class="pr-t">${esc(g.name||'Untitled')}</span><span class="pr-p ${done?'is-done':''}"><b>${pct}%</b> done</span>${tl}<span class="pr-m">${meta.map(x=>`<span>${x}</span>`).join('')}${over?`<em class="is-over">${over} overdue</em>`:''}</span><span class="sr-only">${pct}% complete${over?', '+over+' overdue':''}</span></a>`;
  }).join('');
}
function homeTrackers(trackers){
  return trackers.map(t=>{ const pts=(t.points||[]).slice().sort((a,b)=>a.date.localeCompare(b.date)); const last=pts[pts.length-1], prev=pts[pts.length-2];
    const fmt = v => t.unit==='$' ? '$'+fmtNum(v,t.decimals) : fmtNum(v,t.decimals);
    const ch = last && prev ? Number(last.value)-Number(prev.value) : null;
    return `<a class="tcard" href="#i-${esc(t.id)}"><span class="tc-t">${esc(t.name||'Untitled')}</span><span class="tc-v">${last?fmt(last.value)+(t.unit&&t.unit!=='$'?`<small>${esc(t.unit)}</small>`:''):'—'}</span><span class="tc-m">${last?(ch!==null&&ch!==0?`${ch>0?'Up':'Down'} ${fmtNum(Math.abs(ch),t.decimals)} since ${esc(dateLabel(prev.date))}`:'Since '+esc(dateLabel(last.date))):'No entries yet'}</span>${pts.length>1?`<svg viewBox="0 0 200 36" preserveAspectRatio="none" aria-hidden="true"><path d="${sparkPath(pts.slice(-24),200,36,t.step)}" fill="none" vector-effect="non-scaling-stroke"/></svg>`:''}</a>`; }).join('');
}
function renderHome(c){
  const d = new Date(), pool = openTasks();
  const billItems = itemsOf(i=>i.type==='bills'), trackers = itemsOf(i=>i.type==='tracker');
  const B = homeBills(billItems), A = homeAgenda(), boards = homeBoards(), projects = homeProjects();
  const billsOver = B.due30.filter(u=>u.days<0).length;
  const stacksN = kanbans().length;
  const KPI = {
    open:   n => ({cls:'', cap: stacksN ? 'across '+plural(stacksN,'stack') : 'no stacks yet'}),
    overdue:n => ({cls:n?'is-over':'', cap: n ? 'past their due date' : 'nothing late'}),
    week:   n => ({cls:n?'is-soon':'', cap: 'due today to '+shortDay(ymd(new Date(Date.now()+7*864e5)))}),
    waiting:n => ({cls:n?'is-soon':'', cap: 'waiting or blocked'}),
  };
  const kpi = (attrs, label, n, k, off) => `<button type="button" class="kpi ${k.cls}" ${attrs} ${off?'aria-disabled="true"':''}><span class="kp-l">${label}</span><b>${n}</b><span class="kp-c">${k.cap}</span></button>`;
  const panel = (id, title, aside, body, empty, cls='') => `<section class="hpanel ${cls}" aria-labelledby="${id}"><header class="hp-h"><h2 id="${id}">${title}</h2>${aside?`<span class="hp-a">${aside}</span>`:''}</header><div class="hp-b">${body || `<p class="hempty">${empty}</p>`}</div></section>`;
  const legend = `<span class="slegend" aria-hidden="true"><i class="s-todo"></i>To do<i class="s-on"></i>Ongoing<i class="s-doing"></i>In progress</span>`;
  c.innerHTML = `<div class="wrap dash-wrap"><div class="dash">
    <header class="dash-h"><h1>Home</h1><p>${DAY[d.getDay()]} ${d.getDate()} ${MONTH[d.getMonth()]} ${d.getFullYear()}</p></header>
    <div class="kpis" role="group" aria-label="Summary">${QUICK.map(q=>{ const n=pool.filter(q.test).length; return kpi(`data-quick="${q.id}"`, q.label, n, KPI[q.id](n), !n&&q.id!=='open'); }).join('')}${billItems.length?kpi(`data-open="item:${esc(billItems[0].id)}"`, 'Bills due in 30 days', B.due30.length, {cls:billsOver?'is-over':B.due30.length?'is-soon':'', cap: billsOver ? billsOver+' overdue' : B.sum ? '$'+fmtNum(B.sum,0)+' in total' : 'nothing due'}, false):''}</div>
    <div class="dash-g"><div class="dash-c c-1">
      ${panel('hWeek', 'This week', A.count ? plural(A.count,'item') : '', A.html, 'Nothing due this week. Tasks with a due date in the next 7 days show here, and so do table dates marked “Show on Home”.', 'p-week')}</div><div class="dash-c c-2">
      ${panel('hBills', 'Bills & renewals', B.sum ? '$'+fmtNum(B.sum,0)+' due in 30 days' : '', B.body, billItems.length ? 'No active bills. Open your Bills item to add one.' : 'No bills yet. Create a Bills item to track recurring bills and renewals.', 'p-bills')}</div><div class="dash-c c-3">
      ${panel('hBoards', 'Boards', boards ? legend : '', boards, 'No Kanban yet. Create one to track tasks in stacks.', 'p-boards')}
      ${panel('hProj', 'Projects', '', projects, 'No Gantt charts yet. Create one to plan a project on a timeline.', 'p-proj')}
      ${panel('hTrk', 'Trackers', '', trackers.length?`<div class="tcards">${homeTrackers(trackers)}</div>`:'', 'No trackers yet. A tracker charts a number over time, like a loan rate.', 'p-trk')}
    </div></div></div></div>`;
}

/* ----- All tasks (across every Kanban) ----- */
const PRIO = {high:{label:'High',short:'High'},med:{label:'Medium',short:'Medium'},low:{label:'Low',short:'Low'}};
const PRANK = {high:0,med:1,low:2,'':3};
const DEFAULT_FLAGS = [{id:'waiting',label:'Waiting',color:'amber',who:true},{id:'hold',label:'On hold',color:'slate'},{id:'decision',label:'Needs decision',color:'violet'},{id:'blocked',label:'Blocked',color:'red'}];
const FLAG_LIST_ORDER = ['waiting','hold','decision','blocked'];
const flags = () => { const l = S.flags || DEFAULT_FLAGS; if(flags.src!==l){ flags.src=l; flags.out = l.map(f => f.id==='waiting' && f.label==='Waiting on someone' ? {...f, label:'Waiting'} : f).map((f,i)=>({f,i})).sort((a,b)=>{ const x=FLAG_LIST_ORDER.indexOf(a.f.id), y=FLAG_LIST_ORDER.indexOf(b.f.id); return (x<0?99:x)-(y<0?99:y) || a.i-b.i; }).map(o=>o.f); } return flags.out; };
const flagOf = id => flags().find(f=>f.id===id);
/* Priority = signal bars (1 low, 2 medium, 3 high); count carries the meaning, colour backs it up. */
const PLEVEL = {low:1, med:2, high:3};
const prioIcon = p => { p = PLEVEL[p] ? p : 'low'; const n=PLEVEL[p];   // three thin outlined bars in the priority's colour; 1, 2 or 3 of them filled
  return `<svg class="pbars p-${p}" viewBox="0 0 14 12" aria-hidden="true">${[0,1,2].map(i=>`<rect class="ol ${i<n?'on':''}" x="${i*5+.5}" y="${8.5-i*4}" width="2.4" height="${3+i*4}" rx=".8"/>`).join('')}</svg>`; };
const bangHTML = p => PRIO[p] ? `<span class="prio p-${p}" role="img" aria-label="${PRIO[p].label} priority" title="${PRIO[p].label} priority">${prioIcon(p)}</span>` : '';
const FLAG_SHORT = {waiting:'Waiting', blocked:'Blocked', hold:'On hold', decision:'Needs decision'};
const flagShort = f => FLAG_SHORT[f.id] || f.label;
/* one-line chip: short flag name plus who, cut off with … if long */
/* A task shows the most serious flag among its own flag and its open subtasks' flags. */
const FLAG_ORDER = ['blocked','waiting','decision','hold'];
const flagRank = id => { const i = FLAG_ORDER.indexOf(id); return i>=0 ? i : FLAG_ORDER.length + Math.max(0, flags().findIndex(f=>f.id===id)); };
function effFlag(t){
  return flagOf(t.flag) ? {flag:t.flag, who:t.flagWho||'', from:null} : null;   // only the task's own flag; subtasks show theirs
}
/* Flags that take a detail: Waiting asks who, Blocked and On hold ask why. */
const FLAG_ASK = {waiting:'Who?', blocked:'Why?', hold:'Why?', decision:'Why?'};
const flagAsk = f => !f ? '' : (FLAG_ASK[f.id] || (f.who ? 'Who?' : ''));
const flagAskLabel = f => 'Reason';
const chipHTML = (t, cls='') => { const e=effFlag(t); const f=e&&flagOf(e.flag); if(!f) return ''; const who = flagAsk(f) && e.who ? e.who : '';
  return `<span class="chip ${cls}" style="--fc:${colorOf(f.color)}" title="${esc(f.label)}${who?' · '+esc(who):''}${e.from?' (subtask: '+esc(e.from.text)+')':''}">${esc(flagShort(f))}${who?` · ${esc(who)}`:''}</span>`; };
const byDue = (a,b) => (a.due||'9999').localeCompare(b.due||'9999');
function taskRow(t){
  const b = itemById(t.boardId); const d = t.due ? dueLabel(t.due) : null; const col = {upcoming:'To Do',todo:'To Do',doing:'In Progress',ongoing:'Ongoing',done:'Done',backburner:'Backburner'}[t.col];
  return `<button class="lrow" data-open="task:${esc(t.id)}"><span class="t">${bangHTML(t.priority)}${esc(t.title||'Untitled')}${chipHTML(t)}</span><span class="m"><i style="--c:${itemColor(b)}"></i>${esc(b?.name||'')} · <span class="status ${t.col}">${col}</span></span><span class="r ${d?d.cls:''}">${d?esc(d.t):''}</span></button>`;
}
const doneYear = t => t.doneAt ? new Date(t.doneAt).getFullYear() : CUR_YEAR;
/* ----- Kanban item: Board / List / Archive of its stacks ----- */
function renderKanban(k, root){
  const V = S.tasksView; const mode = V.mode || 'board';
  const stacks = stacksOf(k.id);
  const ids = new Set(stacks.map(b=>b.id));
  [...V.boards].forEach(id=>{ if(!ids.has(id)) V.boards.delete(id); });
  const shown = stacks.filter(b=>V.boards.size===0 || V.boards.has(b.id));
  const pool = S.tasks.filter(t=>ids.has(t.boardId) && t.col!=='done' && (V.bb || t.col!=='backburner') && (V.boards.size===0 || V.boards.has(t.boardId)));
  const q = QUICK.find(x=>x.id===V.quick) || QUICK[0];
  /* Board · List · Archive tabs and the Add stack button keep the same place in every view */
  const VIEWS = {board:'Kanban', timeline:'Gantt', list:'List', archive:'Archive'};
  /* the phone Filter button lives in the dock (renderDock); desktop only needs the View menu here */
  const viewDD = `<div class="fgroup fg-viewdd" role="group" aria-label="View"><span class="fg-l">View</span><button class="chip-btn kb-view" data-act="view" aria-haspopup="menu" aria-expanded="false" aria-label="View: ${VIEWS[mode]}">${VIEWS[mode]}${ICON.chevD}</button></div>`;
  /* three filter groups: Show (quick filters) · Stacks · Include (Done, Backburner) */
  const viewGroup = `<div class="fgroup fg-view" role="group" aria-label="View"><span class="fg-l">View</span>${Object.entries(VIEWS).map(([m,l])=>`<button class="chip-btn" data-mode="${m}" aria-pressed="${mode===m}">${l}</button>`).join('')}</div>`;
  const groups = mode==='archive' ? `<div class="fgroups ${S.filtersOpen?'open':''}" id="kbFilters">${viewGroup}${viewDD}</div>` : `<div class="fgroups ${S.filtersOpen?'open':''}" id="kbFilters">${viewGroup}
    <div class="fgroup" role="group" aria-label="Show"><span class="fg-l">Show</span>${QUICK.map(x=>{const n=pool.filter(x.test).length, on=V.quick===x.id; return `<button class="chip-btn q" data-quick="${x.id}" aria-pressed="${on}" ${!n&&!on&&x.id!=='open'?'disabled':''}>${esc(x.label)} <b>${n}</b></button>`}).join('')}</div>
    <div class="fgroup" role="group" aria-label="Stacks"><span class="fg-l">Stacks</span><button class="chip-btn" data-fb="" aria-pressed="${V.boards.size===0}">All</button>${stacks.map(b=>`<button class="chip-btn" data-fb="${esc(b.id)}" aria-pressed="${V.boards.has(b.id)}">${esc(b.name)}</button>`).join('')}<button class="chip-btn add-stack" data-act="add-stack" title="Add a stack">${ICON.plus}Stack</button></div>
    <div class="fgroup" role="group" aria-label="Include"><span class="fg-l">Include</span><button class="chip-btn" data-act="done" aria-pressed="${S.showDone && V.quick==='open'}" ${V.quick==='open'?'':'disabled title="Done is hidden while a filter is on"'}>Done</button><button class="chip-btn" data-act="og" aria-pressed="${V.og}">Ongoing</button><button class="chip-btn" data-act="bb" aria-pressed="${V.bb}">Backburner</button></div>
    ${viewDD}
  </div>`;
  /* one row: the filter groups, then Board · List · Archive at the right end (they never move between views) */
  const tabs = `<div class="kb-bar">${groups}</div>`;
  if(mode==='archive'){ root.innerHTML = `<div class="kb">${tabs}<div id="kbArch"></div></div>`; return renderArchive($('#kbArch'), stacksOf(k.id)); }
  if(!stacks.length){ root.innerHTML = `<div class="kb">${tabs}<div class="panel empty-state"><b>No stacks yet</b>A stack is a set of To Do, In Progress and Done columns, for example Home or Work. <button class="pill" data-act="add-stack" style="margin-top:12px">${ICON.plus} Add a stack</button></div></div>`; return; }
  if(mode==='board'){
    root.innerHTML = `<div class="kb tasks-board">${tabs}${shown.length ? '<div id="lanesRoot"></div>' : `<div class="panel empty-state">Pick a stack above.</div>`}</div>`;
    if(shown.length) TYPE_VIEWS.kanban.lanes(shown, $('#lanesRoot'), {bb:V.bb, og:V.og, done:S.showDone, test: V.quick==='open' ? null : q.test});
    return;
  }
  if(mode==='timeline'){
    root.innerHTML = `<div class="kb kb-tl">${tabs}${shown.length ? '<div id="tlRoot"></div>' : `<div class="panel empty-state">Pick a stack above.</div>`}</div>`;
    if(shown.length) TYPE_VIEWS.timeline.render(shown, $('#tlRoot'), {k, bb:V.bb, done:S.showDone, test: V.quick==='open' ? null : q.test});
    return;
  }
  const list = pool.filter(q.test);
  const tie = (a,b) => byDue(a,b) || (a.updated||'').localeCompare(b.updated||'');
  let gs;
  if(V.sort==='priority'){ list.sort((a,b)=>(PRANK[a.priority||'']-PRANK[b.priority||''])||tie(a,b)); gs=['high','med','low'].map(p=>({title:PRIO[p].label+' priority', bang:p, items:list.filter(t=>(PLEVEL[t.priority]?t.priority:'low')===p)})); }
  else if(V.sort==='board'){ list.sort((a,b)=>(PRANK[a.priority||'']-PRANK[b.priority||''])||tie(a,b)); gs=stacks.map(b=>({title:b.name, items:list.filter(t=>t.boardId===b.id)})); }
  else if(V.sort==='due'){ list.sort((a,b)=>byDue(a,b)||(PRANK[a.priority||'']-PRANK[b.priority||''])); gs=[{title:'By due date', items:list}]; }
  else { list.sort((a,b)=>(b.updated||'').localeCompare(a.updated||'')); gs=[{title:'Recently updated', items:list}]; }
  gs = gs.filter(g=>g.items.length);
  root.innerHTML = `<div class="kb">${tabs}
    <div class="toolbar"><span class="lbl" id="sLbl">Sort</span><div class="seg" role="group" aria-labelledby="sLbl">${[['priority','Priority'],['due','Due date'],['board','Stack'],['updated','Recently updated']].map(([m,l])=>`<button data-sort="${m}" aria-pressed="${V.sort===m}">${l}</button>`).join('')}</div></div>
    ${gs.length ? gs.map(g=>`<section class="panel"><div class="panel-h"><h2>${g.bang?bangHTML(g.bang):''}${esc(g.title)}</h2><span class="caption">${g.items.length}</span></div><div class="list-rows">${g.items.map(taskRow).join('')}</div></section>`).join('')
      : `<div class="panel empty-state">${pool.length?'Nothing matches these filters.':'No open tasks. Nice work.'}</div>`}
  </div>`;
}
function kanbanClick(e, k){
  const V = S.tasksView;
  const vb = e.target.closest('[data-act="view"]');
  if(vb){ openMenu(vb, [['board','Kanban'],['timeline','Gantt'],['list','List'],['archive','Archive']].map(([m,l])=>({label:l, value:m, checked:(V.mode||'board')===m})), m => { V.mode=m; ls.set('lo.tasksMode', m); render(true); restoreFocus('[data-act="view"]'); }, 'View'); return true; }
  if(e.target.closest('[data-act="filters"]')){ S.filtersOpen=!S.filtersOpen; render(true); restoreFocus('[data-act="filters"]'); return true; }
  const md = e.target.closest('[data-mode]'); if(md){ V.mode=md.dataset.mode; ls.set('lo.tasksMode', md.dataset.mode); S.filtersOpen=false; render(true); restoreFocus(`[data-mode="${md.dataset.mode}"]`); return true; }
  const so = e.target.closest('[data-sort]'); if(so && !e.target.closest('.tbl')){ V.sort=so.dataset.sort; ls.set('lo.sort',so.dataset.sort); render(true); return true; }
  const fb = e.target.closest('[data-fb]'); if(fb){ const id=fb.dataset.fb, B=V.boards; if(!id) B.clear(); else B.has(id)?B.delete(id):B.add(id); render(true); return true; }
  if(e.target.closest('[data-act="bb"]')){ V.bb=!V.bb; render(true); return true; }
  if(e.target.closest('[data-act="og"]')){ V.og=!V.og; ls.set('lo.showOngoing', V.og?'1':'0'); render(true); return true; }
  if(e.target.closest('[data-act="done"]')){ toggleShowDone(); return true; }
  if(e.target.closest('[data-act="add-stack"]')){ addStack(k, e.target.closest('[data-act]')); return true; }
  const sm = e.target.closest('[data-act="stack-menu"]');
  if(sm){ const st = itemById(sm.dataset.sid); const sib = st ? stacksOf(st.parent) : []; const i = sib.indexOf(st);
    if(st) openMenu(sm, [{label:'Rename…', value:'rename'}, ...(sib.length>1?[{label:'Move up', value:'up', disabled:i===0}, {label:'Move down', value:'down', disabled:i===sib.length-1}]:[]), {sep:true}, {label:'Remove stack…', value:'del', danger:true}], async v => {
      if(v==='up' || v==='down') moveStack(st, v==='up'?-1:1);
      if(v==='rename'){ const n = await promptModal({title:'Rename stack', label:'Name', value:st.name, opener:sm}); if(n){ docPatch('items', st.id, {name:n}); render(true); } }
      if(v==='del') removeStack(st, sm); }, 'Stack options'); return true; }
  const mv = e.target.closest('[data-smove]'); if(mv){ const st=itemById(mv.dataset.sid); if(st){ moveStack(st, mv.dataset.smove==='up'?-1:1); restoreFocus(`[data-smove="${mv.dataset.smove}"][data-sid="${CSS.escape(st.id)}"]:not([disabled])`); } return true; }
  const yr = e.target.closest('[data-year]'); if(yr){ S.archiveYear=+yr.dataset.year; render(true); return true; }
  return false;
}

/* Swap a stack with its neighbour above (-1) or below (+1); every stack of the Kanban gets a clean order number */
function moveStack(st, d){
  const sib = stacksOf(st.parent); const i = sib.indexOf(st), j = i + d; if(i<0 || j<0 || j>=sib.length) return;
  [sib[i], sib[j]] = [sib[j], sib[i]]; sib.forEach((s, k) => { if(s.order!==k) docPatch('items', s.id, {order:k}); }); render(true);
}
/* ----- Archive (finished tasks by year) ----- */
function renderArchive(c, stacks){
  const ids = new Set(stacks.map(s=>s.id));
  const done = S.tasks.filter(t=>t.col==='done' && ids.has(t.boardId));
  const years = [...new Set([CUR_YEAR, ...done.map(doneYear)])].sort((a,b)=>b-a);
  if(!S.archiveYear || !years.includes(S.archiveYear)) S.archiveYear = years[0];
  const items = done.filter(t=>doneYear(t)===S.archiveYear).sort((a,b)=>(b.doneAt||'').localeCompare(a.doneAt||''));
  const months = [];
  items.forEach(t=>{ const m = t.doneAt ? MONTH[new Date(t.doneAt).getMonth()] : 'Undated'; let g=months.find(x=>x.m===m); if(!g){g={m,items:[]}; months.push(g)} g.items.push(t); });
  c.innerHTML = `<p class="sub" style="margin:0 0 12px">${S.archiveYear===CUR_YEAR?`Done tasks stay on the board until 1 January, then they live here under ${CUR_YEAR}.`:`Open a task and change its status to bring it back to the board.`}</p>
    <div class="seg" role="group" aria-label="Year" style="margin-bottom:14px">${years.map(y=>`<button data-year="${y}" aria-pressed="${y===S.archiveYear}">${y} · ${done.filter(t=>doneYear(t)===y).length}</button>`).join('')}</div>
    ${months.length ? months.map(g=>`<section class="panel"><div class="panel-h"><h2>${esc(g.m)}</h2><span class="caption">${g.items.length}</span></div><div class="list-rows">${g.items.map(t=>{const b=itemById(t.boardId); return `<button class="lrow" data-open="task:${esc(t.id)}"><span class="t">${esc(t.title)}</span><span class="m">${esc(b?.name||'')}</span><span class="r" style="color:var(--up)">${t.doneAt?esc(shortDate(t.doneAt)):''}</span></button>`}).join('')}</div></section>`).join('')
      : `<div class="panel empty-state">No finished tasks for ${S.archiveYear} yet.</div>`}`;
}

/* ----- Search across everything ----- */
function snippet(text, q){ const i=text.toLowerCase().indexOf(q); if(i<0) return ''; const s=Math.max(0,i-40); return (s?'…':'')+text.slice(s, i+q.length+60).replace(/\s+/g,' ')+(i+q.length+60<text.length?'…':''); }
function searchHits(){
  const q = S.q.trim().toLowerCase();
  const res = [];
  for(const it of S.items){
    const top = topOf(it);
    if((it.name||'').toLowerCase().includes(q)) res.push({k:'item', it:top, t:it.name, m:isTop(it) ? TYPES[it.type].label : top.name+' · '+TYPES[it.type].label});
    if(it.type==='note' && (it.body||'').toLowerCase().includes(q)) res.push({k:'item', it:top, t:top.name, m:snippet(it.body,q)});
    if(it.type==='checklist') (it.entries||[]).filter(e=>e.text.toLowerCase().includes(q)).forEach(e=>res.push({k:'item', it:top, t:e.text, m:top.name+' · checklist item'}));
    if(it.type==='bills') (it.bills||[]).filter(b=>[b.asset,b.category,b.institution,b.ref,b.notes].join(' ').toLowerCase().includes(q)).forEach(b=>res.push({k:'item', it, t:[b.category,b.asset].filter(Boolean).join(NB_DOT), m:it.name+' · '+(b.institution||'')}));
    if(it.type==='tracker') (it.points||[]).filter(p=>(p.note||'').toLowerCase().includes(q)).forEach(p=>res.push({k:'item', it, t:p.note, m:it.name+' · '+dateLabel(p.date)}));
  }
  for(const t of S.tasks){ const hay=[t.title,t.notes,t.flagWho,...(t.checklist||[]).map(c=>c.text),...(t.log||[]).map(l=>l.text)].join(' ').toLowerCase(); if(hay.includes(q)){ const b=itemById(t.boardId); if(!b) continue; if(b.type==='gsection'){ const g=topOf(b); if(g) res.push({k:'item', it:g, t:t.title, m:g.name+' · Gantt task', gtask:t.id}); } else res.push({k:'task', t, it:b}); } }
  for(const r of S.rows){ const it=itemById(r.itemId); if(!it) continue; const vals=Object.values(r.values||{}).map(v=>String(v)); if(vals.join(' ').toLowerCase().includes(q)){ const tf=(it.fields||[]).find(f=>f.type==='text'); res.push({k:'row', it:topOf(it), r, t:(tf&&r.values?.[tf.id])||'Row', m:topOf(it).name}); } }
  const seen = new Set(); const uniq = res.filter(x=>{ const key=x.k+(x.t?.id||'')+(x.it?.id||'')+(x.r?.id||'')+(typeof x.t==='string'?x.t:''); if(seen.has(key)) return false; seen.add(key); return true; });
  return uniq;
}
/* phone: while the menu is open the page behind it is hidden, so show the matches inside the menu too */
function syncSideRes(){
  const box = $('#sideRes'); if(!box) return;
  const on = !!S.q.trim() && matchMedia('(max-width:860px)').matches && document.body.classList.contains('side-open');
  document.body.classList.toggle('side-searching', on);
  if(!on){ box.hidden = true; box.innerHTML = ''; return; }
  const hits = searchHits();
  box.hidden = false;
  box.innerHTML = `<p class="sr-h" role="status">${plural(hits.length,'result')}</p>` + hits.slice(0,30).map(x => {
    const it = x.it, t = x.k==='task' ? x.t.title : (x.t||'Untitled'), m = x.k==='task' ? it.name+' · Task' : (x.m||it.name);
    return `<a class="sr-row" href="#i-${esc(it.id)}"${x.gtask?` data-gtask="${esc(x.gtask)}"`:''}><span class="sr-t">${esc(t||'Untitled')}</span><span class="sr-m">${esc(m)}</span></a>`; }).join('');
}
function renderSearch(c){
  const uniq = searchHits();
  c.innerHTML = `<div class="wrap narrow"><div><p class="eyebrow">Search</p><h1 class="big">“${esc(S.q.trim())}”</h1><p class="sub">${plural(uniq.length,'result')} across items, tasks, rows and notes. ${TOUCH ? 'Tap ✕ in the search box to clear.' : 'Press Esc to clear.'}</p></div>
    ${uniq.length?`<section class="panel"><div class="list-rows">${uniq.slice(0,80).map(x=> x.k==='task'
      ? `<button class="lrow" data-open="task:${esc(x.t.id)}"><span class="t">${esc(x.t.title)}${chipHTML(x.t)}</span><span class="m"><i style="--c:${itemColor(x.it)}"></i>${esc(x.it.name)} · Task</span></button>`
      : `<a class="lrow" href="#i-${esc(x.it.id)}" ${x.gtask?`data-gtask="${esc(x.gtask)}" `:''}style="text-decoration:none;color:inherit"><span class="t">${esc(x.t||'Untitled')}</span><span class="m"><i style="--c:${itemColor(x.it)}"></i>${esc(x.m||'')}</span></a>`).join('')}</div></section>`
      : `<div class="panel empty-state">No matches. Try a shorter word.</div>`}</div>`;
}

/* ---------- content events (core views + delegate to type views) ---------- */
const content = $('#content');
content.addEventListener('click', e => {
  { const gt = e.target.closest('a.lrow[data-gtask]'); if(gt) TYPE_VIEWS.gantt.reveal(gt.dataset.gtask); }
  if(S.q && e.target.closest('a.lrow')){ S.q=''; $('#q').value=''; requestAnimationFrame(()=>render(true)); return; }   // a search result: leave search (even for the page already open)
  const it = currentItem(); const V = it && TYPE_VIEWS[it.type];
  if(e.target.closest('.kpi[aria-disabled="true"]')) return;
  const op = e.target.closest('[data-open]');
  if(op){ const [k,id]=op.dataset.open.split(':'); if(k==='task') TYPE_VIEWS.kanban.openSheet(id, op); else go('i-'+id); return; }
  const qk = e.target.closest('[data-quick]');
  if(qk){ const onK = it?.type==='kanban'; S.tasksView.quick = (onK && S.tasksView.quick===qk.dataset.quick) ? 'open' : qk.dataset.quick; if(onK && S.tasksView.mode==='archive') S.tasksView.mode='board';
    if(!onK){ const k=itemsOf(i=>i.type==='kanban')[0]; if(k) go('i-'+k.id); } else render(true); return; }
  if(it?.type==='kanban' && kanbanClick(e, it)) return;
  if(V) V.click?.(e, it);
});
content.addEventListener('input', e => { if(e.target.id==='itemTitle') fitTitle(e.target); const it=currentItem(); if(it) TYPE_VIEWS[it.type]?.input?.(e, it); });
content.addEventListener('change', e => {
  const it = currentItem(); if(!it) return;
  if(e.target.id==='itemTitle'){ const v=e.target.value.trim()||'Untitled'; if(v!==it.name){ docPatch('items', it.id, {name:v}); renderSide(); renderBar(); } return; }
  TYPE_VIEWS[it.type]?.change?.(e, it);
});
content.addEventListener('keydown', e => {
  const it = currentItem();
  if(e.target.matches?.('#itemTitle, .lane-name') && (e.key==='Enter' || e.key==='Escape')){ e.preventDefault(); if(e.key==='Escape' && e.target.id==='itemTitle'){ const it=currentItem(); if(it) e.target.value = it.name||''; fitTitle(e.target); } e.target.blur(); return; }
  if(it) TYPE_VIEWS[it.type]?.keydown?.(e, it);
});

/* ---------- sidebar events ---------- */
$('#side').addEventListener('click', async e => {
  const a = e.target.closest('[data-act]'); if(!a) { if(e.target.closest('.nav-item')) document.body.classList.remove('side-open'); return; }
  const act = a.dataset.act;
  if(act==='fold'){ const id=a.dataset.fid; S.collapsed.has(id)?S.collapsed.delete(id):S.collapsed.add(id); ls.set('lo.collapsed', JSON.stringify([...S.collapsed])); renderSide(); restoreFocus(`[data-act="fold"][data-fid="${CSS.escape(id)}"]`); return; }
  if(act==='new-item') return openNewItem({opener:a});
  if(act==='new-folder') return newFolder(a);
  if(act==='folder-menu') return folderMenu(a, a.dataset.fid);
  if(act==='item-menu'){ e.preventDefault(); return itemMenu(a, itemById(a.dataset.iid)); }
  if(act==='app-menu') return appMenu(a);
});
$('#q').addEventListener('input', e => { S.q = e.target.value; render(true); });
$('#sideRes').addEventListener('click', e => { { const gt = e.target.closest('a.sr-row[data-gtask]'); if(gt) TYPE_VIEWS.gantt.reveal(gt.dataset.gtask); } if(e.target.closest('a.sr-row')){ S.q=''; $('#q').value=''; document.body.classList.remove('side-open'); requestAnimationFrame(()=>render(true)); } });
$('#q').addEventListener('keydown', e => { if(e.key==='Escape'){ e.stopPropagation(); e.target.value=''; S.q=''; render(true); e.target.blur(); } if(e.key==='Enter') document.body.classList.remove('side-open'); });
/* Desktop sidebar: by default it auto-hides to a thin strip of icons and opens while the pointer or keyboard focus is in it.
   The button at its top keeps it open (pinned); [ does the same. On a phone the sidebar is the ☰ drawer. */
function syncSidePin(){
  const pinned = ls.get('lo.sidePinned')==='1', desk = !matchMedia('(max-width:860px)').matches;
  document.body.classList.toggle('side-rail', desk && !pinned);
  document.body.classList.toggle('side-pinned', desk && pinned);
  const b = $('#sideToggle'); b.setAttribute('aria-pressed', pinned); b.setAttribute('aria-label', pinned ? 'Auto-hide the sidebar' : 'Keep the sidebar open'); b.title = (pinned ? 'Auto-hide sidebar' : 'Keep sidebar open') + ' ( [ )';
}
$('#sideToggle').addEventListener('click', () => {
  if(matchMedia('(max-width:860px)').matches){ document.body.classList.toggle('side-open'); return; }
  ls.set('lo.sidePinned', ls.get('lo.sidePinned')==='1' ? '0' : '1'); syncSidePin();
  if(document.body.classList.contains('side-rail')){ $('#side').classList.remove('peek'); document.activeElement?.blur?.(); }
});
matchMedia('(max-width:860px)').addEventListener('change', syncSidePin);
$('#sideScrim').addEventListener('click', () => document.body.classList.remove('side-open'));
$('#fab').addEventListener('click', () => document.body.classList.toggle('side-open'));
/* dock: Filter opens the same Filter panel as before; + New task opens the new-task sheet (on a Kanban page) */
$('#dock').addEventListener('click', e => {
  if(e.target.closest('#dkUndo')){ undoLast(); return; }
  const k = currentItem(); if(!k || k.type!=='kanban') return;
  if(e.target.closest('#dkFilter')){ S.filtersOpen = !S.filtersOpen; render(true); restoreFocus('#dkFilter'); return; }
  if(e.target.closest('#dkNew')){
    const V = S.tasksView; if((V.mode||'board')!=='board'){ V.mode='board'; ls.set('lo.tasksMode','board'); }   // new tasks are added on the board
    S.filtersOpen = false; TYPE_VIEWS.kanban.openNewTask(k, e.target.closest('#dkNew'));   // phone: a small bottom sheet (stack, status, name); the N key and the column + buttons are unchanged
  }
});
/* What's new: hover the version on desktop, tap it on a phone */
(() => {
  const btn = $('#verBtn'); if(!btn) return; let pop = null, t = null;
  const close = () => { pop?.remove(); pop = null; btn.setAttribute('aria-expanded','false'); };
  const open = () => {
    if(pop) return; const list = Array.isArray(CHANGELOG) ? CHANGELOG : [];
    pop = document.createElement('div'); pop.className = 'chlog'; pop.setAttribute('role','dialog'); pop.setAttribute('aria-label','What\'s new');
    pop.innerHTML = `<h3>What's new</h3>` + list.slice(0,3).map(v => `<section><h4>${esc(v.v)} <span>${esc(v.d)}</span></h4><ul>${v.items.map(i=>`<li>${esc(i)}</li>`).join('')}</ul></section>`).join('');
    document.body.appendChild(pop); const r = btn.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
    pop.style.top = Math.max(8, (r.bottom + 6 + pop.offsetHeight > innerHeight - 8) ? r.top - pop.offsetHeight - 6 : r.bottom + 6) + 'px';   // the version now lives at the bottom of the sidebar, so the card opens upwards
    btn.setAttribute('aria-expanded','true');
    pop.addEventListener('mouseenter', () => clearTimeout(t)); pop.addEventListener('mouseleave', () => { t = setTimeout(close, 250); });
  };
  let quiet = false;   // focus we set ourselves (after Esc) shouldn't reopen it
  if(!TOUCH){ btn.addEventListener('mouseenter', () => { clearTimeout(t); open(); }); btn.addEventListener('mouseleave', () => { t = setTimeout(close, 250); }); btn.addEventListener('focus', () => { if(!quiet) open(); }); btn.addEventListener('blur', () => { t = setTimeout(close, 250); }); }
  btn.addEventListener('click', e => { e.stopPropagation(); pop ? close() : open(); });
  document.addEventListener('click', e => { if(pop && !pop.contains(e.target)) close(); });
  document.addEventListener('keydown', e => { if(e.key==='Escape' && pop){ close(); quiet = true; btn.focus(); setTimeout(() => { quiet = false; }, 0); } });
})();
/* keep the menu button's label right however the menu was opened or closed */
new MutationObserver(() => { const open = document.body.classList.contains('side-open'), f = $('#fab'); f.setAttribute('aria-expanded', open); f.setAttribute('aria-label', open ? 'Close menu' : 'Menu'); f.title = open ? 'Close menu' : 'Menu'; }).observe(document.body, {attributes:true, attributeFilter:['class']});
/* No zooming: block pinch (Safari gesture events), double-tap zoom (touch-action) and ctrl+wheel zoom. */
/* Safari keeps a page's zoom, and older builds let it auto-zoom into small text boxes. Pinching is blocked only at
   100%, so a zoomed-in page can always be pinched back out; and the page snaps back to 100% whenever it finds itself zoomed. */
const isZoomed = () => (window.visualViewport?.scale || 1) > 1.01;
['gesturestart','gesturechange'].forEach(ev => document.addEventListener(ev, e => { if(!isZoomed() && !(ev==='gesturechange' && e.scale<1)) e.preventDefault(); }, {passive:false}));
function resetZoom(){
  const wait = 2000 - (Date.now() - (resetZoom.last||0));   // at most one attempt every 2 s, so it can't loop if Safari ignores it
  if(wait > 0){ clearTimeout(resetZoom.t); resetZoom.t = setTimeout(resetZoom, wait); return; }
  if(!isZoomed() || window.__recentFocusOut?.() || document.activeElement?.matches?.('input,textarea,select,[contenteditable="true"]')) return;
  const m = document.querySelector('meta[name=viewport]'); if(!m) return;
  const base = 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover';
  resetZoom.last = Date.now();
  m.content = base.replace('initial-scale=1','initial-scale=1.0,minimum-scale=1'); setTimeout(() => { m.content = base; }, 60);
}
window.visualViewport?.addEventListener('resize', () => { clearTimeout(resetZoom.t); resetZoom.t = setTimeout(resetZoom, 250); });
document.addEventListener('focusout', () => setTimeout(resetZoom, 800));   // after the keyboard has finished closing
window.addEventListener('pageshow', () => setTimeout(resetZoom, 100));
setTimeout(resetZoom, 300);
document.addEventListener('touchmove', e => { if((e.touches.length>1 && !isZoomed()) || S.dragging) e.preventDefault(); }, {passive:false});
document.addEventListener('wheel', e => { if(e.ctrlKey) e.preventDefault(); }, {passive:false});
(() => { let m = document.querySelector('meta[name=viewport]'); if(!m){ m=document.createElement('meta'); m.name='viewport'; document.head.appendChild(m); } m.content='width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover'; })();

async function newFolder(opener){
  const name = await promptModal({title:'New folder', label:'Name', placeholder:'e.g. Finance, Travel, Health', action:'Create folder', opener});
  if(!name) return;
  docSet('folders', {id:uid(), name, order:S.folders.length, created:nowIso(), updated:nowIso()});
  render(true); toast('Folder “'+name+'” created');
}
function folderMenu(anchor, fid){
  const f = folderById(fid); if(!f) return;
  const fs = sortedFolders(); const i = fs.findIndex(x=>x.id===fid);
  openMenu(anchor, [
    {label:'New item here…', value:'new'}, {label:'Rename…', value:'rename'},
    ...(i>0?[{label:'Move up', value:'up'}]:[]), ...(i<fs.length-1?[{label:'Move down', value:'down'}]:[]),
    {sep:true}, {label:'Delete folder…', value:'del', danger:true}
  ], async v => {
    if(v==='new') return openNewItem({folderId:fid, opener:anchor});
    if(v==='rename'){ const n = await promptModal({title:'Rename folder', label:'Name', value:f.name, opener:anchor}); if(n){ docPatch('folders', fid, {name:n}); render(true); } }
    if(v==='up'||v==='down'){ const j = v==='up'?i-1:i+1; const other=fs[j]; const a=f.order??i, b=other.order??j; docPatch('folders', fid, {order:b===a?j:b}); docPatch('folders', other.id, {order:a===b?i:a}); render(true); }
    if(v==='del'){
      const its = itemsIn(fid);
      const ok = await confirmModal({title:`Delete “${f.name}”?`, body: its.length ? `Its ${plural(its.length,'item')} will move to Unfiled. Nothing inside is deleted.` : 'The folder is empty.', action:'Delete folder', opener:anchor});
      if(!ok) return;
      const snap = clone(f); const moved = its.map(x=>x.id);
      its.forEach(x=>docPatch('items', x.id, {folderId:''})); docDel('folders', fid); render(true);
      toast('Folder deleted', () => { docSet('folders', snap); moved.forEach(id=>docPatch('items', id, {folderId:fid})); });
    }
  }, 'Folder options');
}
function appMenu(anchor){
  const theme = ls.get('lo.theme','system');
  openMenu(anchor, [
    {label:'New item…', value:'new', ...(TOUCH?{}:{kbd:'N'})},
    {sep:true}, {head:'Appearance'},
    {label:'Match system', value:'t-system', checked:theme==='system'}, {label:'Light', value:'t-light', checked:theme==='light'}, {label:'Dark', value:'t-dark', checked:theme==='dark'},
    {sep:true}, {label:'Status flags…', value:'flags'}, {label:'Export…', value:'export'}, {label:'Import…', value:'import'}, ...(ls.get('lo.preImport','')?[{label:'Undo last import…', value:'undoimport'}]:[]), ...(Store.demo?[{label:'Reset demo data', value:'reset'}]:[]), ...(TOUCH?[]:[{label:'Keyboard shortcuts', value:'keys', kbd:'?'}]),
    ...(Store.fire ? [{sep:true}, {label:(Store.db.user?.email||'Signed in'), value:'acct'}, {label:'Lock', value:'lock'}, {label:'Sign out', value:'signout'}, ...(Store.db.unreadable()?[{label:`Remove ${plural(Store.db.unreadable(),'unreadable record')}…`, value:'purge', danger:true}]:[])] : []),
    {sep:true}, {head:bkLastLabel()}, {head:'Version '+APP_VERSION},
  ], v => {
    if(v==='new') openNewItem({opener:anchor});
    if(v==='lock') Store.db.lock();
    if(v==='signout') Store.db.signOut();
    if(v==='purge') confirmModal({title:'Remove unreadable records?', body:`${plural(Store.db.unreadable(),'record')} were saved with an earlier passphrase, so they can’t be opened with this one. Removing them can’t be undone. Everything you can see stays as it is.`, action:'Remove', opener:anchor}).then(async ok => { if(ok){ const n = await Store.db.purgeUnreadable(); toast(`Removed ${plural(n,'unreadable record')}`); } });
    if(v==='folder') newFolder(anchor);
    if(v.startsWith('t-')){ setTheme(v.slice(2)); }
    if(v==='flags') TYPE_VIEWS.kanban.openFlagsModal(anchor);
    if(v==='export') openExport(anchor);
    if(v==='import') openImport(anchor);
    if(v==='undoimport') bkUndoLast();
    if(v==='reset') Store.db.reset();
    if(v==='keys') openKeys(anchor);
  }, 'Life Organiser options');
}
function setTheme(t){ ls.set('lo.theme', t); if(t==='system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t); }
/* ----- item options (right-click an item in the sidebar, or its ••• on touch) ----- */
function itemMenu(anchor, it){
  if(!it) return;
  openMenu(anchor, [
    {label:'Rename…', value:'rename'},
    {label:'Move to folder…', value:'move'},
    ...(it.type==='kanban'?[{label:'Add stack…', value:'stack'}, {label:'Status flags…', value:'flags'}]:[]),
    ...(it.type==='gantt'?[{label:'Add section…', value:'gsection'}]:[]),
    ...(it.type==='tracker'?[{label:'Tracker settings…', value:'tsettings'}]:[]),
    {sep:true}, {label:'Delete…', value:'del', danger:true}
  ], async v => {
    if(v==='rename'){ const n = await promptModal({title:'Rename', label:'Name', value:it.name||'', opener:anchor}); if(n){ docPatch('items', it.id, {name:n}); render(true); } }
    if(v==='move') openMenu(anchor, [{label:'No folder', value:'', checked:!it.folderId}, ...sortedFolders().map(f=>({label:f.name, value:f.id, checked:it.folderId===f.id}))], fid => { docPatch('items', it.id, {folderId:fid, order:itemsOf(i=>TYPE_GROUP[i.type] && (i.folderId||'')===fid).length}); render(true); toast('Moved to '+(folderById(fid)?.name||'No folder')); }, 'Move to folder');
    if(v==='stack') addStack(it, anchor);
    if(v==='gsection') TYPE_VIEWS.gantt.addSection(it, anchor);
    if(v==='flags') TYPE_VIEWS.kanban.openFlagsModal(anchor);
    if(v==='tsettings') TYPE_VIEWS.tracker.settingsModal(it, anchor);
    if(v==='del') deleteItem(it, anchor);
  }, 'Item options');
}
function folderMenu(anchor, fid){
  const f = folderById(fid); if(!f) return;
  openMenu(anchor, [
    {label:'New page here…', value:'new'}, {label:'Rename…', value:'rename'},
    {sep:true}, {label:'Delete folder…', value:'del', danger:true}
  ], async v => {
    if(v==='new') return openNewItem({folderId:fid, type:'page', opener:anchor});
    if(v==='rename'){ const n = await promptModal({title:'Rename folder', label:'Name', value:f.name, opener:anchor}); if(n){ docPatch('folders', fid, {name:n}); render(true); } }
    if(v==='del'){
      const its = S.items.filter(i=>isTop(i) && i.folderId===fid);
      const ok = await confirmModal({title:`Delete “${f.name}”?`, body: its.length ? `Its ${plural(its.length,'page')} will move out of the folder. Nothing inside is deleted.` : 'The folder is empty.', action:'Delete folder', opener:anchor});
      if(!ok) return;
      const snap = clone(f); const moved = its.map(x=>x.id);
      its.forEach(x=>docPatch('items', x.id, {folderId:''})); docDel('folders', fid); render(true);
      toast('Folder deleted', () => { docSet('folders', snap); moved.forEach(id=>docPatch('items', id, {folderId:fid})); });
    }
  }, 'Folder options');
}
async function addStack(k, opener){
  const n = await promptModal({title:'Add stack', label:'Name', placeholder:'e.g. Work', action:'Add', opener});
  if(!n) return;
  docSet('items', {id:uid(), type:'stack', parent:k.id, name:n, order:stacksOf(k.id).length, created:nowIso(), updated:nowIso()});
  render(true); toast('Added stack “'+n+'”');
}
async function removeStack(st, opener){
  const kids = S.tasks.filter(t=>t.boardId===st.id);
  const ok = await confirmModal({title:`Remove “${st.name}”?`, body:`This removes the stack${kids.length?' and its '+plural(kids.length,'task'):''}. You can undo for a few seconds.`, action:'Remove stack', opener});
  if(!ok) return;
  const snap = clone(st), ks = clone(kids);
  kids.forEach(t=>docDel('tasks', t.id)); docDel('items', st.id); render(true);
  toast('Removed “'+st.name+'”', () => { docSet('items', snap); ks.forEach(t=>docSet('tasks', t)); });
}
function colourModal(it, opener){
  let col = it.color || TYPES[it.type].color;
  const m = openModal(`<h2 id="mTitle">Colour</h2><div class="swatches" role="group" aria-label="Colour">${Object.entries(COLORS).map(([k,v])=>`<button class="sw" data-k="${k}" style="--c:${v}" aria-label="${k}" aria-pressed="${k===col}"></button>`).join('')}</div><div class="row-end"><button class="btn" data-x="no">Cancel</button><button class="pill" data-x="yes">Save</button></div>`, {opener});
  m.onclick = e => { const sw=e.target.closest('.sw'); if(sw){ col=sw.dataset.k; $$('.sw',m).forEach(s=>s.setAttribute('aria-pressed', s===sw)); return; } const b=e.target.closest('[data-x]'); if(!b) return; closeModal(); if(b.dataset.x==='yes'){ docPatch('items', it.id, {color:col}); render(true); } };
}
async function deleteItem(it, opener){
  const parts = it.type==='kanban' ? stacksOf(it.id) : it.type==='gantt' ? sectionsOf(it.id) : it.type==='page' ? blocksOf(it.id) : [];
  const tasks = it.type==='kanban' || it.type==='gantt' ? S.tasks.filter(t=>parts.some(p=>p.id===t.boardId)) : [];
  const rows = S.rows.filter(r=>r.itemId===it.id || parts.some(p=>p.id===r.itemId));
  const what = it.type==='kanban' ? plural(parts.length,'stack')+' and '+plural(tasks.length,'task') : it.type==='gantt' ? plural(parts.length,'section')+' and '+plural(tasks.length,'task') : it.type==='page' ? plural(parts.length,'block') : it.type==='tracker' ? plural((it.points||[]).length,'entry').replace('entrys','entries') : it.type==='bills' ? plural((it.bills||[]).length,'bill') : '';
  /* a Meal planner master list that trips use: each of those trips keeps its own copy of the restaurants it needs */
  const detach = it.type==='meal' && it.template ? TYPE_VIEWS.meal.detach(it) : [];
  const ok = await confirmModal({title:`Delete “${it.name}”?`, body:`This deletes the ${TYPES[it.type].label.toLowerCase()}${what?' and its '+what:''}.${detach.length?` ${plural(detach.length,'trip')} use${detach.length===1?'s':''} this list (${esc(detach.map(d=>d.name||'Untitled').join(', '))}); each keeps its own copy of the restaurants and its meal plan.`:''} You can undo for a few seconds.`, action:'Delete', opener});
  if(!ok) return;
  const snap = clone(it), ps = clone(parts), ts = clone(tasks), rs = clone(rows);
  /* Firebase writes are one encrypted doc each, so order them: the trips keep their own copies first, and the master is only deleted once those writes succeeded */
  if(detach.length){
    const res = await Promise.all(detach.map(d=>docPatch('items', d.id, d.patch)));
    if(res.some(r=>r!==true)){
      detach.forEach((d,i)=>{ if(res[i]===true) docPatch('items', d.id, d.before); });
      render(true); toast('Couldn’t update the trips that use “'+it.name+'”, so nothing was deleted.', null, true); return;
    }
  }
  ts.forEach(t=>docDel('tasks', t.id)); rs.forEach(r=>docDel('rows', r.id)); ps.forEach(p=>docDel('items', p.id)); docDel('items', it.id);
  if(S.route.id===it.id) go('home'); else render(true);
  toast('Deleted “'+it.name+'”', () => { docSet('items', snap).then(ok => { if(ok!==false) detach.forEach(d=>docPatch('items', d.id, d.before)); render(true); }); ps.forEach(p=>docSet('items', p)); ts.forEach(t=>docSet('tasks', t)); rs.forEach(r=>docSet('rows', r)); });
}

/* 1.0.0-beta.19, once: old Kanban boards become stacks inside one "Kanban"; every old note, checklist and table
   becomes a Page holding it as its first block. Edit dates are kept. */
function migrate19(){
  S.migrated19 = true;
  const keep = it => ({updated: it.updated || nowIso()});
  const boards = S.items.filter(i=>i.type==='kanban' && !i.container);
  if(boards.length){
    let k = S.items.find(i=>i.type==='kanban' && i.container);
    if(!k){ k = {id:uid(), type:'kanban', container:true, name:'Kanban', folderId:'', order:-1, created:nowIso(), updated:nowIso()}; docSet('items', k); }
    boards.sort((a,b)=>(a.order??0)-(b.order??0)).forEach((b,i)=>docPatch('items', b.id, {type:'stack', parent:k.id, order:i, folderId:'', hidden:false, ...keep(b)}));
  }
  S.items.filter(i=>['note','checklist','collection'].includes(i.type) && !i.parent).forEach(it => {
    const p = {id:uid(), type:'page', name:it.name||'Untitled', folderId:it.folderId||'', order:it.order??0, created:it.created||nowIso(), updated:it.updated||nowIso()};
    docSet('items', p); docPatch('items', it.id, {parent:p.id, order:0, folderId:'', ...keep(it)});
  });
}

/* beta.20: any item can sit in any folder, so items without a folder become one ordered list: the custom items keep
   their place above the pages, as the menu showed them before. Runs once (every top-level item then carries nav:1). */
function migrateNav20(){
  const top = S.items.filter(i=>isTop(i) && TYPE_GROUP[i.type]);
  if(!top.some(i=>!i.nav)) return;
  const rank = i => TYPE_GROUP[i.type]==='custom' ? 0 : 1;
  const lists = {}; top.forEach(i=>{ const f = i.folderId && folderById(i.folderId) ? i.folderId : ''; (lists[f] ||= []).push(i); });
  Object.values(lists).forEach(l => l.sort((a,b)=>rank(a)-rank(b) || byOrder(a,b)).forEach((i,n) => docPatch('items', i.id, {order:n, nav:1, updated:i.updated||nowIso()})));
}
/* ----- New item: always starts blank ----- */
function buildItem(type, name, folderId, parent){
  const base = {id:uid(), type, name, folderId:parent?'':(folderId||''), order: parent ? blocksOf(parent).length : itemsOf(i=>TYPE_GROUP[i.type] && (i.folderId||'')===(folderId||'')).length, ...(parent?{}:{nav:1}), created:nowIso(), updated:nowIso()};
  if(parent) base.parent = parent;
  if(type==='kanban') base.container = true;
  if(type==='note') base.body = '';
  if(type==='collection') Object.assign(base, TYPE_VIEWS.collection.template('blank'));
  if(type==='tracker') Object.assign(base, {unit:'', decimals:1, step:false, points:[]});
  if(type==='bills') base.bills = [];
  if(type==='meal') Object.assign(base, {tz:'Asia/Tokyo', start:'', end:'', shops:[], plan:{}});
  if(type==='checklist') base.entries = [];
  return base;
}
function openNewItem({folderId, type='page', opener}={}){
  let t = TYPES[type] && !TYPES[type].part ? type : 'page';
  let fid = folderId ?? (currentItem()?.folderId || '');
  const draw = () => {
    const nameVal = $('#niName')?.value || '';
    const tile = ([k,v]) => `<button class="type-opt" data-type="${k}" aria-pressed="${k===t}"><span class="ti" aria-hidden="true">${ICON[k]}</span><b>${v.label}</b><span>${esc(v.desc)}</span></button>`;
    const m = openModal(`<h2 id="mTitle">New item</h2>
      <label class="field"><span class="lbl">Name</span><input class="txt-in" id="niName" value="${esc(nameVal)}" placeholder="e.g. Home Loan Rate, Japan Trip" maxlength="80" autofocus></label>
      <div class="field"><span class="lbl" id="tyL">Type</span><div class="type-grid" role="group" aria-labelledby="tyL">${tile(['page', TYPES.page]).replace('class="type-opt"','class="type-opt wide"')}${Object.entries(TYPES).filter(([k,v])=>!v.part && k!=='page').map(tile).join('')}</div></div>
      ${S.folders.length?`<div class="field"><span class="lbl">Folder</span><button class="pop wide" id="niFolder" aria-haspopup="menu" aria-expanded="false"><span class="lbl-t">${esc(folderById(fid)?.name||'No folder')}</span>${ICON.chev}</button></div>`:''}
      <div class="row-end"><button class="btn" data-x="no">Cancel</button><button class="pill" data-x="yes">Create ${TYPES[t].label.toLowerCase()}</button></div>`, {opener, wide:true});
    m.onclick = e => {
      const ty = e.target.closest('[data-type]'); if(ty){ t=ty.dataset.type; draw(); focusName(); return; }
      const fb = e.target.closest('#niFolder'); if(fb){ openMenu(fb, [{label:'No folder', value:'', checked:!fid}, ...sortedFolders().map(f=>({label:f.name, value:f.id, checked:fid===f.id}))], v=>{ fid=v; fb.querySelector('.lbl-t').textContent = folderById(v)?.name||'No folder'; }, 'Folder'); return; }
      const b = e.target.closest('[data-x]'); if(!b) return;
      if(b.dataset.x==='no') return closeModal();
      create();
    };
    m.onkeydown = e => { if(e.key==='Enter' && e.target.id==='niName'){ e.preventDefault(); create(); } };
  };
  const focusName = (sel) => requestAnimationFrame(()=>{ const n=$('#niName'); if(n){ n.focus(); if(sel) n.select(); else n.setSelectionRange(n.value.length, n.value.length); } });
  const create = () => {
    const name = $('#niName').value.trim() || 'Untitled '+TYPES[t].label.toLowerCase();
    const it = buildItem(t, name, fid);
    docSet('items', it);
    if(t==='kanban') docSet('items', {id:uid(), type:'stack', parent:it.id, name:'Tasks', order:0, created:nowIso(), updated:nowIso()});
    if(t==='gantt') docSet('items', {id:uid(), type:'gsection', parent:it.id, name:'Tasks', order:0, created:nowIso(), updated:nowIso()});
    closeModal(); go('i-'+it.id);
  };
  draw(); focusName(true);
}

/* ----- touch gestures (phone) -----
   Swipe sideways anywhere to move the board. Screen edges are left to the browser. The menu opens from the floating button. */
(() => {
  const narrow = () => matchMedia('(max-width:860px)').matches;
  const side = $('#side');
  let g = null;
  const hScroller = el => { for(let n=el; n && n!==document.body; n=n.parentElement){ if(n.scrollWidth>n.clientWidth+2 && /(auto|scroll)/.test(getComputedStyle(n).overflowX)) return n; } return null; };
  const boardScroller = () => matchMedia('(max-width:760px)').matches && $('#content .lane-cols') ? null : $('#content [data-hs]');   // phone Kanban: each stack's row of columns scrolls natively
  function snapPoints(sc){ const r=sc.getBoundingClientRect(); const first=sc.querySelector('.col'); if(!first) return [0]; const row=first.parentElement; return $$(':scope > .col', row).map(el=>Math.max(0, Math.min(el.getBoundingClientRect().left - r.left + sc.scrollLeft - (parseFloat(getComputedStyle(sc).paddingLeft)||0), sc.scrollWidth-sc.clientWidth))); }
  document.addEventListener('touchstart', e => {
    g = null;
    if(e.touches.length!==1 || S.dragging || window.__sheetOpen || modalOpen() || menuEl) return;
    const t = e.touches[0], el = e.target;
    if(el.closest('input,textarea,select,[contenteditable="true"],.menu')) return;
    if(t.clientX < 24 || t.clientX > innerWidth-24) return;   // leave the screen edges to the browser's back / forward swipe
    const isOpen = document.body.classList.contains('side-open');
    g = {x0:t.clientX, y0:t.clientY, t0:Date.now(), axis:null, el, isOpen,
         own: hScroller(el), board: boardScroller(), mode:null};
    if(g.own === side) g.own = null;
  }, {passive:true});
  document.addEventListener('touchmove', e => {
    if(!g || S.dragging) { if(g && S.dragging) g=null; return; }
    const t = e.touches[0], dx = t.clientX-g.x0, dy = t.clientY-g.y0;
    if(!g.axis){ if(Math.abs(dx)<10 && Math.abs(dy)<10) return; g.axis = Math.abs(dx) > Math.abs(dy)*1.2 ? 'x' : 'y'; if(g.axis==='y'){ g=null; return; }
      const nw = narrow();
      if(g.isOpen) g.mode=null;
      else if(g.own && g.own!==g.board) g.mode=null;     // other sideways scrollers (filter chips, tables) scroll natively
      else if(g.board){ g.mode='board'; g.sl=g.board.scrollLeft; g.board.style.scrollSnapType='none'; }
      if(!g.mode){ g=null; return; }
    }
    if(g.mode==='board') g.board.scrollLeft = g.sl - dx;
    g.dx = dx; g.lastX = t.clientX; g.lastT = Date.now();
  }, {passive:true});
  function end(){
    if(!g || !g.mode){ g=null; return; }
    const dx = g.dx||0, dt = Math.max(1, Date.now()-g.t0), fast = Math.abs(dx)/dt > .45;
    if(g.mode==='board'){
      const sc = g.board, pts = snapPoints(sc), cur = sc.scrollLeft;
      let i = pts.reduce((bi,p,j)=>Math.abs(p-cur)<Math.abs(pts[bi]-cur)?j:bi, 0);
      if(fast || Math.abs(dx)>40){ const startI = pts.reduce((bi,p,j)=>Math.abs(p-g.sl)<Math.abs(pts[bi]-g.sl)?j:bi, 0); i = Math.max(0, Math.min(pts.length-1, startI + (dx<0?1:-1))); }
      sc.scrollTo({left:pts[i]??cur, behavior:RM?'auto':'smooth'});
      setTimeout(()=>{ sc.style.scrollSnapType=''; }, 420);
    }
    g = null;
  }
  document.addEventListener('touchend', end, {passive:true});
  document.addEventListener('touchcancel', end, {passive:true});
})();

/* the Bills list is stacked rows on a phone and a table on a wider screen: redraw if the window crosses that line (rotation, split view) */
matchMedia('(max-width:760px)').addEventListener?.('change', () => { if(currentItem()?.type==='bills' && !modalOpen() && !window.__sheetOpen) render(true); });

/* ----- shortcuts ----- */
function openKeys(opener){
  const m = openModal(`<h2 id="mTitle">Keyboard shortcuts</h2>
    <p class="keys-h">Anywhere</p>
    <dl class="keys"><dt><kbd>/</kbd> or <kbd>⌘</kbd><kbd>K</kbd></dt><dd>Search everything</dd><dt><kbd>N</kbd></dt><dd>New task, row, entry or checklist item, depending on the page</dd><dt><kbd>⇧</kbd><kbd>N</kbd></dt><dd>New item</dd><dt><kbd>H</kbd> · <kbd>T</kbd></dt><dd>Home · All tasks</dd><dt><kbd>[</kbd></dt><dd>Show or hide the sidebar</dd><dt><kbd>Esc</kbd></dt><dd>Close a window or menu, clear search</dd></dl>
    <p class="keys-h">Kanban</p>
    <dl class="keys"><dt><kbd>Enter</kbd></dt><dd>Open the focused card</dd><dt><kbd>⌥</kbd> <kbd>←</kbd> <kbd>→</kbd></dt><dd>Move the card to the previous or next column</dd><dt><kbd>⌥</kbd> <kbd>↑</kbd> <kbd>↓</kbd></dt><dd>Move the card up or down</dd></dl>
    <p class="keys-h">Kanban, Gantt view</p>
    <dl class="keys"><dt><kbd>↑</kbd> <kbd>↓</kbd></dt><dd>Previous or next task</dd><dt><kbd>Enter</kbd></dt><dd>Open the task</dd><dt><kbd>⌥</kbd> <kbd>←</kbd> <kbd>→</kbd></dt><dd>Move its dates one day (a week in Quarter)</dd><dt><kbd>⌥</kbd> <kbd>⇧</kbd> <kbd>←</kbd> <kbd>→</kbd></dt><dd>Move the due date only</dd></dl>
    <p class="keys-h">Gantt chart</p>
    <dl class="keys"><dt><kbd>↑</kbd> <kbd>↓</kbd></dt><dd>Previous or next row</dd><dt><kbd>Enter</kbd></dt><dd>Open the task</dd><dt><kbd>⌥</kbd> <kbd>←</kbd> <kbd>→</kbd></dt><dd>Move the bar one day</dd><dt><kbd>⌥</kbd> <kbd>⇧</kbd> <kbd>←</kbd> <kbd>→</kbd></dt><dd>Change the due date by a day</dd><dt><kbd>Delete</kbd></dt><dd>Delete the task (with Undo)</dd><dt><kbd>Esc</kbd></dt><dd>Cancel a drag</dd><dt><kbd>⌘</kbd> scroll</dt><dd>Zoom the timeline</dd></dl>
    <p class="note">On Windows use <kbd>Ctrl</kbd> for <kbd>⌘</kbd> and <kbd>Alt</kbd> for <kbd>⌥</kbd>.</p>
    <div class="row-end"><button class="pill" data-x>Done</button></div>`, {opener});
  m.onclick = e => { if(e.target.closest('[data-x]')) closeModal(); };
}
document.addEventListener('keydown', e => {
  if(e.key==='Escape'){
    if(menuEl){ closeMenu(true); return; }
    if(modalOpen()){ closeModal(); return; }
    if(window.__sheetOpen){ closeAnySheet(); return; }
    if(document.body.classList.contains('side-open')){ document.body.classList.remove('side-open'); return; }
    if(S.q){ S.q=''; $('#q').value=''; render(true); return; }
    return;
  }
  if((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==='k'){ e.preventDefault(); if(!modalOpen() && !window.__sheetOpen){ if(matchMedia('(max-width:860px)').matches) document.body.classList.add('side-open'); $('#q').focus(); $('#q').select(); } return; }
  const tg = e.target; const typing = tg.closest && tg.closest('input,textarea,select,[contenteditable="true"],[contenteditable="plaintext-only"]');
  if(typing || e.metaKey || e.ctrlKey || e.altKey || modalOpen() || window.__sheetOpen || menuEl) return;
  if(e.key==='/'){ e.preventDefault(); if(matchMedia('(max-width:860px)').matches) document.body.classList.add('side-open'); $('#q').focus(); return; }
  if(e.key==='?'){ e.preventDefault(); openKeys(null); return; }
  if(e.key==='N'){ e.preventDefault(); openNewItem({}); return; }
  if(e.key==='n'){ e.preventDefault(); const it=currentItem(); if(it && TYPE_VIEWS[it.type].newShortcut) TYPE_VIEWS[it.type].newShortcut(it); else openNewItem({}); return; }
  if(e.key==='h'){ go('home'); return; }
  if(e.key==='t'){ go('tasks'); return; }
  if(e.key==='['){ $('#sideToggle').click(); return; }
});
$('#scrim').addEventListener('click', () => { if(modalOpen()) closeModal(); else if(window.__sheetOpen) closeAnySheet(); });

/* ---------- boot ---------- */
async function start(){
  setTheme(ls.get('lo.theme','system'));
  syncSidePin();
  S.route = parseHash();
  setBackgroundInert();
  render(true);
  if(!(await Store.connect())){
    S.loaded = {folders:true, items:true, tasks:true, rows:true};
    $('#content').innerHTML = window.LO_MODE==='firebase'
      ? `<div class="wrap"><div class="notice">Your organiser couldn’t connect. Check your internet connection, then reload the page.</div></div>`
      : `<div class="wrap"><div class="notice">Your organiser couldn’t load here. Open this page in Claude while signed in, so it can sync between your phone and computer.</div></div>`;
    renderSide(); return;
  }
  if(Store.demo){ const c=$('#demoChip'); if(c) c.hidden=false; }
  if(Store.fire) setTimeout(() => { const n = Store.db.unreadable(); if(n) toast(`${plural(n,'record')} saved with an earlier passphrase can’t be opened. You can remove them from the app menu.`); }, 4000);
  const slow = setTimeout(()=>toast('Still connecting… your items will appear when the connection comes through.'), 10000);
  const onErr = e => { clearTimeout(slow); toast(e?.code==='revoked' ? 'Access to this organiser was removed.' : 'Lost the connection. Reload the page to reconnect.', null, true); };
  const hold = {}; // keep local copies of docs being typed into so incoming snapshots don't overwrite them
  for(const col of ['folders','items','tasks','rows']){
    Store.watch(col, docs => {
      clearTimeout(slow);
      if(col==='items' && window.__typingItem){ const i=docs.findIndex(d=>d.id===window.__typingItem); const local=itemById(window.__typingItem); if(i>-1 && local) docs[i]=local; }
      if(col==='tasks' && window.__typingTask){ const i=docs.findIndex(d=>d.id===window.__typingTask); const local=S.tasks.find(t=>t.id===window.__typingTask); if(i>-1 && local) docs[i]=local; }
      S[col] = docs; S.loaded[col] = true;
      if(col==='items' && !S.migrated19){ migrate19(); migrateNav20(); }
      if(col==='tasks') S.tasks.forEach(t => { if(!PLEVEL[t.priority]) docPatch('tasks', t.id, {priority:'low', updated:t.updated||nowIso()}); });   // beta.25: every task has High, Medium or Low (Low by default)
      if(col==='tasks') docs.filter(t=>t.col==='upcoming').forEach(t=>docPatch('tasks', t.id, {col:'todo'}));   // Upcoming column retired in 1.0.0-beta.13
      render(); refreshOverlays();
      if(col==='tasks' && !S.nudgeSet){ S.nudgeSet=true; setTimeout(bkNudge, 4000); }
    }, onErr);
  }
  Store.watchDoc('meta/settings', d => { S.flags = Array.isArray(d?.flags) ? d.flags : null; render(); refreshOverlays(); }, onErr);
}
