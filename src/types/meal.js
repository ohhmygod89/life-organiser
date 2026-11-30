/* ============================================================
   Meal planner: a trip's restaurants on a grid of days × breakfast / lunch / dinner.
   item = {type:'meal', template?:true, tz:'Asia/Tokyo', start:'YYYY-MM-DD', end:'YYYY-MM-DD',
           shops:[{id, name, area, cuisine, kind:'walkin'|'reserve', link, maps, notes,
                   rule:{type:'none'|'rolling'|'monthly'|'fixed', days, day, ahead, time, at, text}}],
           plan:{'YYYY-MM-DD':{b:[slot], l:[slot], d:[slot]}}}
   slot = {id, sid (shop id), booked:bool, time:'HH:MM', ref, note}
   - Restaurants live in a list beside the grid; drag one into a meal (it stays in the list, greyed once scheduled),
     drag a meal between slots, or back onto the list to take it out. On a phone, tap + in a meal to pick one.
   - Reservation rules follow how TableCheck pages word them:
       rolling  "Reservations open 60 days in advance (at 00:00)"
       monthly  "Reservations for the following month open on the 1st at 10:00" (ahead 1 = following month, 2 = month after next…)
       fixed    a known opening date and time
     From the rule and the planned day, the app works out when booking opens, in the destination's local time.
   - Master list (beta.21): a meal planner with template:true is a master restaurant list (e.g. "Japan restaurants").
     A trip links to one with item.src = <master id>; item.skip = [shop ids unticked for this trip].
     The trip's restaurants = the master's shops not in skip + the trip's own item.shops (trip-only extras).
     Plans keep pointing at shop ids, and shopOf() looks in the trip and then the master (skipped ones too, so a meal
     planned at an unticked restaurant still shows). Editing a master restaurant edits the master for every trip.
     If the master is missing (deleted, or not in an import) its restaurants show as "Missing restaurant".
   - item.meals = ['b','l','d'] (any subset, in order) are the meals shown as columns. Hidden meals keep their plan.
   ============================================================ */
TYPE_VIEWS.meal = (() => {
  const MEALS = [['b','Breakfast'], ['l','Lunch'], ['d','Dinner']];
  const MEAL_NAME = Object.fromEntries(MEALS);
  const TZS = [['Asia/Tokyo','Japan'], ['Asia/Seoul','South Korea'], ['Asia/Taipei','Taiwan'], ['Asia/Hong_Kong','Hong Kong'], ['Asia/Shanghai','China'], ['Asia/Singapore','Singapore'],
    ['Asia/Bangkok','Thailand'], ['Asia/Ho_Chi_Minh','Vietnam'], ['Asia/Jakarta','Indonesia (Jakarta)'], ['Asia/Makassar','Bali'], ['Australia/Adelaide','Adelaide'], ['Australia/Sydney','Sydney / Melbourne'],
    ['Australia/Brisbane','Brisbane'], ['Australia/Perth','Perth'], ['Pacific/Auckland','New Zealand'], ['Pacific/Honolulu','Hawaii'], ['America/Los_Angeles','US Pacific'], ['America/New_York','US Eastern'],
    ['Europe/London','UK'], ['Europe/Paris','France / Central Europe'], ['Europe/Rome','Italy']];
  const AHEAD = [[1,'the following month'], [2,'the month after next'], [3,'3 months ahead']];
  const own = it => it.shops || [];
  const isOwn = (it, id) => own(it).some(s => s.id===id);
  const plan = it => it.plan || {};
  /* the master list a trip links to (null when none, or when it's missing) */
  const masterOf = it => { const m = it.src && !it.template ? itemById(it.src) : null; return m && m.type==='meal' && m.template ? m : null; };
  const skipOf = it => new Set(it.skip || []);
  /* every restaurant a plan may point at (own, then the master's, skipped ones included) vs the ones offered in the list */
  const allShops = it => { const m = masterOf(it), o = own(it); return m ? [...o, ...own(m).filter(s => !o.some(x => x.id===s.id))] : o; };
  const shops = it => { const m = masterOf(it); if(!m) return own(it); const k = skipOf(it); return [...own(m).filter(s => !k.has(s.id) && !isOwn(it, s.id)), ...own(it)]; };   /* a trip's own copy wins over the master's restaurant with the same id */
  const shopOf = (it, id) => allShops(it).find(s => s.id===id);
    const tripsOf = m => S.items.filter(i => i.type==='meal' && !i.template && i.src===m.id);
  const mastersList = () => S.items.filter(i => i.type==='meal' && i.template).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const shown = it => { const k = (it.meals || []).filter(x => MEAL_NAME[x]); return MEALS.filter(([x]) => k.includes(x) || !k.length); };
  /* how many times a restaurant is planned anywhere in a trip's plan (even on days outside the dates) */
  const planCount = (it, sid) => { let n = 0; for(const m of Object.values(plan(it))) for(const [k] of MEALS) n += (m?.[k] || []).filter(x => x.sid===sid).length; return n; };
  const stripShops = (P, ids) => { const P2 = clone(P); for(const d of Object.keys(P2)){ for(const [k] of MEALS) if(P2[d][k]){ P2[d][k] = P2[d][k].filter(x => !ids.has(x.sid)); if(!P2[d][k].length) delete P2[d][k]; } if(!Object.keys(P2[d]).length) delete P2[d]; } return P2; };
  /* planned meals (anywhere in the plan) whose restaurant can't be found in the trip or its master */
  const missingCount = it => { let n = 0; for(const m of Object.values(plan(it))) for(const [k] of MEALS) n += (m?.[k] || []).filter(x => !shopOf(it, x.sid)).length; return n; };
  const tzOf = it => it.tz || 'Asia/Tokyo';
  const fresh = it => itemById(it.id) || it;
  const ui = {};
  const u = it => ui[it.id] ||= {q:'', f:'all', c:''};
  const p2 = n => String(n).padStart(2, '0');
  const phone = () => matchMedia('(max-width:760px)').matches;

  /* ---------- dates and time zones ---------- */
  const addDays = (s, n) => { const [y,m,d] = s.split('-').map(Number); const t = new Date(Date.UTC(y, m-1, d + n)); return t.getUTCFullYear()+'-'+p2(t.getUTCMonth()+1)+'-'+p2(t.getUTCDate()); };
  const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  function tripDays(it){
    if(!it.start || !it.end || it.end < it.start) return [];
    const out = []; for(let d = it.start; d <= it.end && out.length < 90; d = addDays(d, 1)) out.push(d); return out;
  }
  const dow = s => { const [y,m,d] = s.split('-').map(Number); return ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(Date.UTC(y, m-1, d)).getUTCDay()]; };
  const dayLabel = s => { const [,m,d] = s.split('-').map(Number); return dow(s)+' '+d+' '+MON[m-1]; };
  /* the offset of a time zone at a moment, and the moment for a wall-clock date and time there */
  function tzOff(ms, tz){
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone:tz, hourCycle:'h23', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit'})
      .formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ms;
  }
  function zoned(date, time, tz){
    const [y,m,d] = date.split('-').map(Number), [h,mi] = (time || '00:00').split(':').map(Number);
    const g = Date.UTC(y, m-1, d, h || 0, mi || 0); let t = g - tzOff(g, tz); t = g - tzOff(t, tz); return t;
  }
  const ABBR = {'Asia/Tokyo':'JST', 'Asia/Seoul':'KST', 'Australia/Adelaide':'Adelaide time', 'Pacific/Honolulu':'HST'};
  const abbr = tz => ABBR[tz] || (new Intl.DateTimeFormat('en-US', {timeZone:tz, timeZoneName:'short'}).formatToParts(new Date()).find(p => p.type==='timeZoneName') || {}).value || tz;
  const at = (ms, tz, o) => new Intl.DateTimeFormat('en-AU', {timeZone:tz, ...o}).format(new Date(ms));
  const whenText = (ms, tz) => at(ms, tz, {weekday:'short'}) + ' ' + at(ms, tz, {day:'numeric', month:'short'}) + ' ' + at(ms, tz, {hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const tripToday = it => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone:tzOf(it), year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(new Date()).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };

  /* ---------- reservation rules ---------- */
  function opensAt(it, s, date){
    const r = s.rule || {}, tz = tzOf(it);
    if(r.type==='rolling' && +r.days > 0) return zoned(addDays(date, -(+r.days)), r.time || '00:00', tz);
    if(r.type==='monthly' && +r.day > 0){
      const [y,m] = date.split('-').map(Number), k = y*12 + (m-1) - (+r.ahead || 1), yy = Math.floor(k/12), mm = k % 12 + 1;
      return zoned(`${yy}-${p2(mm)}-${p2(Math.min(+r.day, daysIn(yy, mm)))}`, r.time || '00:00', tz);
    }
    if(r.type==='fixed' && r.at) return zoned(r.at.slice(0, 10), r.at.slice(11, 16) || '00:00', tz);
    return null;
  }
  const ord = n => n + (['th','st','nd','rd'][(n % 100 - 20) % 10] || ['th','st','nd','rd'][n % 100] || 'th');
  function ruleText(it, s){
    const r = s.rule || {}, tz = abbr(tzOf(it));
    if(r.type==='rolling' && +r.days > 0) return `Opens ${r.days} days ahead at ${r.time || '00:00'} ${tz}`;
    if(r.type==='monthly' && +r.day > 0) return `Opens on the ${ord(+r.day)} at ${r.time || '00:00'} ${tz} for ${(AHEAD.find(a => a[0]===(+r.ahead || 1)) || AHEAD[0])[1]}`;
    if(r.type==='fixed' && r.at) return `Opens ${whenText(zoned(r.at.slice(0,10), r.at.slice(11,16), tzOf(it)), tzOf(it))} ${tz}`;
    return '';
  }
  /* read a rule from the restaurant's own wording (best effort; you can always set it by hand) */
  function parseRule(text){
    const t = (text || '').toLowerCase(); if(!t.trim()) return null;
    let time = '00:00';
    const hm = t.match(/(\d{1,2})[:：](\d{2})\s*(am|pm)?/), ap = t.match(/\b(\d{1,2})\s*(am|pm)\b/);
    if(hm){ let h = +hm[1]; if(hm[3]==='pm' && h < 12) h += 12; if(hm[3]==='am' && h===12) h = 0; time = p2(h)+':'+hm[2]; }
    else if(ap){ let h = +ap[1]; if(ap[2]==='pm' && h < 12) h += 12; if(ap[2]==='am' && h===12) h = 0; time = p2(h)+':00'; }
    else if(/\bnoon\b/.test(t)) time = '12:00';
    const dm = t.match(/(\d{1,2})\s*(st|nd|rd|th)?\s*(day\s*)?of\s*(each|every|the)\s*month/) || t.match(/on the\s*(\d{1,2})\s*(st|nd|rd|th)/) || t.match(/every month on the\s*(\d{1,2})/);
    if(dm){
      let ahead = 1;
      if(/month after next|two months|2 months/.test(t)) ahead = 2; else if(/three months|3 months/.test(t)) ahead = 3;
      return {type:'monthly', day:+dm[1], ahead, time};
    }
    const dd = t.match(/(\d{1,3})\s*days?\s*(in advance|ahead|before|prior)/) || t.match(/up to\s*(\d{1,3})\s*days/);
    if(dd) return {type:'rolling', days:+dd[1], time};
    const mo = t.match(/(\d)\s*months?\s*(in advance|ahead|before|prior)/);
    if(mo) return {type:'rolling', days:+mo[1] * 30, time};
    return null;
  }

  /* ---------- what's planned ---------- */
  function slotsOf(it){
    const out = [], P = plan(it), days = new Set(tripDays(it));
    for(const [date, m] of Object.entries(P)) if(days.has(date)) for(const [k] of MEALS) (m?.[k] || []).forEach((sl, i) => out.push({date, meal:k, sl, i}));
    return out;
  }
  const usesOf = (it, sid) => slotsOf(it).filter(x => x.sl.sid===sid);
  /* a planned meal's booking state: k = walk | booked | open (book now) | soon (opens within 7 days) | wait | none (no rule) | past */
  function state(it, s, sl, date){
    if(!s || s.kind!=='reserve') return {k:'walk', t:'Walk-in'};
    if(sl.booked) return {k:'booked', t:'Booked' + (sl.time ? ' · ' + sl.time : '')};
    if(date < tripToday(it)) return {k:'past', t:'Not booked'};
    const o = opensAt(it, s, date);
    if(o==null) return {k:'none', t:'Not booked'};
    const now = Date.now(), d = (o - now) / 864e5;
    if(o <= now) return {k:'open', t:'Book now', o};
    return {k:d <= 7 ? 'soon' : 'wait', t:'Opens ' + whenText(o, tzOf(it)), o, d};
  }
  const relText = d => d < 1 ? 'in ' + plural(Math.max(1, Math.round(d * 24)), 'hour') : 'in ' + plural(Math.ceil(d), 'day');

  /* ---------- saving (with undo) ---------- */
  function save(it, patch, msg){
    it = fresh(it); const before = {};
    for(const k of Object.keys(patch)) before[k] = clone(it[k] ?? (k==='plan' ? {} : ['shops','skip','meals'].includes(k) ? [] : ''));
    docPatch('items', it.id, patch); render(true);
    if(msg) toast(msg, () => docPatch('items', it.id, before)); else pushUndo('Meal plan change', () => docPatch('items', it.id, before));
  }
  const editPlan = (it, fn, msg) => { const P = clone(plan(fresh(it))); if(fn(P)===false) return; for(const d of Object.keys(P)){ for(const [k] of MEALS) if(P[d][k] && !P[d][k].length) delete P[d][k]; if(!Object.keys(P[d]).length) delete P[d]; } save(it, {plan:P}, msg); };
  const cell = (P, date, meal) => ((P[date] ||= {})[meal] ||= []);
  function addSlot(it, sid, date, meal, index){
    const s = shopOf(it, sid); if(!s) return;
    editPlan(it, P => { const c = cell(P, date, meal); c.splice(index ?? c.length, 0, {id:uid(), sid, booked:false, time:'', ref:'', note:''}); }, `${s.name} · ${dayLabel(date)} ${MEAL_NAME[meal].toLowerCase()}`);
  }
  function findSlot(P, id){ for(const [date, m] of Object.entries(P)) for(const [k] of MEALS){ const c = m?.[k] || []; const i = c.findIndex(x => x.id===id); if(i >= 0) return {date, meal:k, c, i}; } return null; }
  function moveSlot(it, id, date, meal, index){
    editPlan(it, P => { const f = findSlot(P, id); if(!f) return false; const [sl] = f.c.splice(f.i, 1); const c = cell(P, date, meal); c.splice(Math.min(index ?? c.length, c.length), 0, sl); });
  }
  function removeSlot(it, id){
    const P0 = plan(fresh(it)), f = findSlot(P0, id), s = f && shopOf(it, f.c[f.i].sid);
    editPlan(it, P => { const g = findSlot(P, id); if(!g) return false; g.c.splice(g.i, 1); }, s ? `Took ${s.name} off ${dayLabel(f.date)} ${MEAL_NAME[f.meal].toLowerCase()}` : 'Removed');
  }

  /* ---------- the page ---------- */
  const IC_WALK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13" cy="4.5" r="1.8"/><path d="m9 21 2.5-6.5L14 17v4M8 11l3-3.5 3.5 1.5 2.5 3M11.5 14.5 12.5 9"/></svg>';
  const IC_BOOK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M4 10h16M9 15l2 2 4-4"/></svg>';
  const kindIcon = s => s.kind==='reserve' ? `<i class="mp-k" title="Reservation">${IC_BOOK}</i>` : `<i class="mp-k" title="Walk-in">${IC_WALK}</i>`;
  const kindWord = s => s.kind==='reserve' ? 'Reservation' : 'Walk-in';

  function view(it, root){
    if(it.template) return templateView(it, root);
    if(!tripDays(it).length) return setupView(it, root);
    const days = tripDays(it), P = plan(it), all = slotsOf(it), tz = tzOf(it), ms = shown(it), mk = ms.map(x => x[0]), m = masterOf(it);
    const res = all.map(x => ({...x, s:shopOf(it, x.sl.sid)})).filter(x => x.s?.kind==='reserve');
    const st = res.map(x => state(it, x.s, x.sl, x.date));
    const booked = st.filter(x => x.k==='booked').length, open = st.filter(x => x.k==='open').length, soon = st.filter(x => x.k==='soon').length;
    const td = tripToday(it), n = days.length, lost = missingCount(it);
    const hid = Object.fromEntries(MEALS.map(([k]) => [k, all.filter(x => x.meal===k).length]));
    const chips = (date, meal) => (P[date]?.[meal] || []).map(sl => { const s = shopOf(it, sl.sid);
      if(!s) return `<div class="mp-chip ms-missing" data-slot="${esc(sl.id)}" tabindex="0" role="button" aria-label="Missing restaurant, ${esc(MEAL_NAME[meal])} ${esc(dayLabel(date))}"><span class="mp-cn"><span class="mp-ct">Missing restaurant</span></span><span class="mp-cs">Not in this trip's list</span></div>`;
      const x = state(it, s, sl, date), cu = (s.cuisine || '').trim();
      return `<div class="mp-chip ms-${x.k}" data-slot="${esc(sl.id)}" tabindex="0" role="button" aria-label="${esc(s.name)}${cu ? ', ' + esc(cu) : ''}, ${esc(MEAL_NAME[meal])} ${esc(dayLabel(date))}: ${esc(x.t)}">
        <span class="mp-cn"><span class="mp-ct">${cu ? `<span class="mp-cu">${esc(cu)}</span><span class="mp-sep" aria-hidden="true"> · </span>` : ''}${esc(s.name)}</span></span><span class="mp-cs">${kindIcon(s)}<span class="mp-cst">${esc(x.t)}${x.k==='soon' ? ' · ' + relText(x.d) : ''}</span></span></div>`; }).join('');
    const mealBtn = ([k, l]) => { const on = mk.includes(k), c = hid[k];
      return `<button data-mp-meal="${k}" aria-pressed="${on}" title="${on ? 'Showing ' + l.toLowerCase() : l + ' is hidden' + (c ? '. Its ' + plural(c, 'planned meal') + (c===1 ? ' is' : ' are') + ' kept and still counted.' : '')}">${l}${!on && c ? `<i class="mp-hc" aria-label="${plural(c, 'planned meal')} hidden">${c}</i>` : ''}</button>`; };
    root.innerHTML = `<div class="mp" data-mp="${esc(it.id)}" style="--mc:${ms.length}">
      <div class="mp-bar">
        <div class="mp-trip"><b>${esc(dayLabel(days[0]))} – ${esc(dayLabel(days[n-1]))} ${days[n-1].slice(0,4)}</b><span>${plural(n, 'day')} · ${esc((TZS.find(z => z[0]===tz) || [tz, tz])[1])} · now ${esc(at(Date.now(), tz, {weekday:'short', hour:'2-digit', minute:'2-digit', hourCycle:'h23'}))} ${esc(abbr(tz))}</span></div>
        <div class="mp-sum" role="status">${res.length ? `<span><b>${booked}</b> of ${res.length} reservations booked</span>` : '<span>No reservations planned yet</span>'}${open ? `<span class="is-over"><b>${open}</b> to book now</span>` : ''}${soon ? `<span class="is-soon"><b>${soon}</b> opening this week</span>` : ''}</div>
      </div>
      <div class="mp-tools">
        <button class="chip-btn" data-mp-act="trip">${ICON.cal || ''}Trip dates</button>
        <div class="mp-meals" role="group" aria-label="Meals to show">${MEALS.map(mealBtn).join('')}</div>
        <button class="chip-btn mp-from" data-mp-act="from" title="Choose the master restaurant list this trip uses"><span class="mp-fl">Restaurants from</span> <b>${m ? esc(m.name) : it.src ? 'Missing list' : 'This trip only'}</b></button>
        ${!m && !it.src && own(it).length ? `<button class="chip-btn" data-mp-act="master" title="Move this trip's restaurants into a master list that other trips can use">Make master list</button>` : ''}
        <button class="chip-btn mp-ph" data-mp-act="list" aria-expanded="${!!u(it).open}">Restaurants <b>${shops(it).length}</b></button>
      </div>
      ${(it.src && !m) || lost ? `<p class="mp-warn" role="status"><span>${it.src && !m ? 'Its master list isn\'t here any more (deleted, or not in the file you imported). Restaurants that came from it show as missing.' : `${plural(lost, 'planned meal')} point${lost===1 ? 's' : ''} at ${lost===1 ? 'a restaurant' : 'restaurants'} that ${lost===1 ? 'isn\'t' : 'aren\'t'} in this trip's list, so ${lost===1 ? 'it shows' : 'they show'} as missing.`}</span><span class="mp-wa">${it.src && !m ? '<button class="btn sm" data-mp-act="from">Choose a master list</button>' : ''}${lost ? '<button class="btn sm" data-mp-act="dropmissing">Take missing meals off</button>' : ''}</span></p>` : ''}
      <div class="mp-main">
        <div class="mp-grid" role="table" aria-label="Meals by day">
          <div class="mp-row mp-head" role="row"><span role="columnheader">Day</span>${ms.map(([, l]) => `<span role="columnheader">${l}</span>`).join('')}</div>
          ${days.map((d, i) => `<div class="mp-row${d===td ? ' is-today' : ''}${d < td ? ' is-past' : ''}" role="row" data-date="${d}">
            <div class="mp-day" role="rowheader"><b>Day ${i + 1}</b><span>${esc(dayLabel(d))}${d===td ? ' · today' : ''}</span></div>
            ${ms.map(([k, l]) => `<div class="mp-cell" role="cell" data-meal-label="${l}"><div class="mp-slots" data-date="${d}" data-meal="${k}">${chips(d, k)}</div><button class="mp-add" data-add="${d}|${k}" aria-label="Add ${l.toLowerCase()} on ${esc(dayLabel(d))}" title="Add ${l.toLowerCase()}">${ICON.plus}</button></div>`).join('')}
          </div>`).join('')}
        </div>
        ${listHTML(it, false)}
      </div></div>`;
    bind(it, root);
  }

  const cuKey = s => (s.cuisine || '').trim().toLowerCase();
  const subLine = (it, s) => [s.area, s.cuisine, !it.template && masterOf(it) && isOwn(it, s.id) ? 'This trip only' : ''].filter(Boolean).join(' · ') || kindWord(s);
  function listHTML(it, wide){
    const U = u(it), q = U.q.trim().toLowerCase(), uses = {}, m = masterOf(it), list0 = shops(it), leftOut = m ? own(m).filter(s => skipOf(it).has(s.id) && !isOwn(it, s.id)).length : 0;
    if(it.template) tripsOf(it).forEach(t => Object.values(plan(t)).forEach(d => MEALS.forEach(([k]) => (d?.[k] || []).forEach(sl => (uses[sl.sid] ||= new Set()).add(t.id)))));
    else slotsOf(it).forEach(x => (uses[x.sl.sid] ||= []).push(x));
    const match = s => (!q || [s.name, s.area, s.cuisine, s.notes].join(' ').toLowerCase().includes(q)) && (!U.c || cuKey(s)===U.c) &&
      (U.f==='all' || (U.f==='free' && !uses[s.id]) || (U.f==='reserve' && s.kind==='reserve') || (U.f==='walkin' && s.kind!=='reserve'));
    const list = list0.filter(match).sort(it.template ? (a, b) => (cuKey(a) || '￿').localeCompare(cuKey(b) || '￿') || (a.name || '').localeCompare(b.name || '') : (a, b) => (!!uses[a.id] - !!uses[b.id]) || (a.name || '').localeCompare(b.name || ''));
    const seg = (v, l) => `<button data-mp-f="${v}" aria-pressed="${U.f===v}">${l}</button>`;
    const cus = [...new Map(list0.filter(s => cuKey(s)).map(s => [cuKey(s), s.cuisine.trim()])).entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const row = s => { const us = uses[s.id] || [], mine = !it.template && us.length;
      return `<div class="mp-shop${mine ? ' is-used' : ''}" data-shop="${esc(s.id)}">
        <button class="mp-sn" data-edit-shop="${esc(s.id)}" title="Edit ${esc(s.name)}">${kindIcon(s)}<span class="mp-st"><b>${esc(s.name || 'Untitled')}</b><span>${esc(subLine(it, s))}</span></span></button>
        ${mine ? `<span class="mp-used" title="${esc(us.map(x => dayLabel(x.date) + ' ' + MEAL_NAME[x.meal].toLowerCase()).join(', '))}">${esc(us.length > 1 ? plural(us.length, 'meal') : dayLabel(us[0].date).replace(/^\w+ /, '') + ' ' + MEAL_NAME[us[0].meal].toLowerCase())}</span>`
          : it.template && us.size ? `<span class="mp-used" title="Planned in ${esc([...us].map(id => itemById(id)?.name).filter(Boolean).join(', '))}">${esc(us.size > 1 ? 'In ' + plural(us.size, 'trip') : 'In 1 trip')}</span>`
          : s.kind==='reserve' && ruleText(it, s) ? `<span class="mp-rule" title="${esc(ruleText(it, s))}">${esc(ruleText(it, s).replace(/^Opens /, ''))}</span>` : ''}
      </div>`; };
    const empty = !list0.length ? (it.template ? 'Add the restaurants you like in this country. Trips can then use this list.' : m ? 'Every restaurant in the master list is left out of this trip. Choose restaurants to bring some back.' : 'Add the restaurants you want to try. Then drag them into a meal.') : 'No restaurants match.';
    return `<aside class="mp-list${wide ? ' wide' : ''}${U.open && !wide ? ' open' : ''}" aria-label="Restaurants">
      <div class="mp-lh"><h2>Restaurants <span>${list0.length}</span></h2><button class="pill sm" data-mp-act="addshop">${ICON.plus}Add</button></div>
      ${m ? `<p class="mp-src">From <b>${esc(m.name)}</b>${leftOut ? ` · ${leftOut} left out` : ''}<button class="link" data-mp-act="choose">Choose restaurants</button></p>` : ''}
      <input class="txt-in mp-q" type="search" placeholder="Search restaurants" value="${esc(U.q)}" data-mp-q aria-label="Search restaurants" autocomplete="off">
      <div class="mp-fr"><div class="seg mp-f" role="group" aria-label="Show">${seg('all','All')}${it.template ? '' : seg('free','Not planned')}${seg('reserve','Booking')}${seg('walkin','Walk-in')}</div>
        ${it.template && cus.length > 1 ? `<select class="txt-in mp-cf" data-mp-c aria-label="Food type"><option value="">All food types</option>${cus.map(([k, l]) => `<option value="${esc(k)}"${U.c===k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>` : ''}</div>
      <div class="mp-shops" data-shops>${list.map(row).join('') || `<p class="mp-none">${empty}</p>`}</div>
      ${it.template || !list0.length ? '' : `<p class="mp-hint">${TOUCH ? 'Tap + in a meal to add a restaurant.' : 'Drag a restaurant into a meal. Drag it back here to take it out.'}</p>`}
    </aside>`;
  }

  function setupView(it, root){
    const masters = mastersList(), trips = S.items.filter(i => i.type==='meal' && !i.template && i.id!==it.id && shops(i).length).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    const cur = masterOf(it) ? 'link:' + it.src : '';   /* an empty list unless the trip was made from a master ("New trip from this list") */
    const opt = (v, l) => `<option value="${esc(v)}"${v===cur ? ' selected' : ''}>${esc(l)}</option>`;
    const canPick = (masters.length || trips.length) && !own(it).length;
    root.innerHTML = `<section class="panel mp-setup">
      <h2>Set up your trip</h2><p class="note">Pick the dates and where you're going. Times for bookings use the destination's local time.</p>
      <div class="mp-form">
        <label class="field"><span class="lbl">First day</span><input class="txt-in" type="date" id="mpStart" value="${esc(it.start || '')}"></label>
        <label class="field"><span class="lbl">Last day</span><input class="txt-in" type="date" id="mpEnd" value="${esc(it.end || '')}"></label>
        <label class="field"><span class="lbl">Destination time</span><select class="txt-in" id="mpTz">${TZS.map(([z, l]) => `<option value="${z}"${z===tzOf(it) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        ${canPick ? `<label class="field mp-wide"><span class="lbl">Restaurants</span><select class="txt-in" id="mpFrom">
          ${masters.length ? `<optgroup label="Use a master list (stays up to date)">${masters.map(o => opt('link:' + o.id, `${o.name} (${own(o).length})`)).join('')}</optgroup>` : ''}
          <optgroup label="Copy restaurants into this trip">${masters.map(o => opt('copy:' + o.id, `Copy of ${o.name} (${own(o).length})`)).join('')}${trips.map(o => opt('copy:' + o.id, `Copy from ${o.name} (${shops(o).length})`)).join('')}</optgroup>
          ${opt('', 'Start with an empty list')}</select>
          <span class="mp-hint-s" id="mpFromNote"></span></label>` : ''}
      </div>
      <div class="row-end"><button class="pill" data-mp-act="setup">Start planning</button></div>
    </section>${own(it).length ? listHTML(it, true) : ''}`;
    fromNote(root, false);
    bind(it, root);
  }
  function fromNote(root = document, setTz = true){
    const sel = $('#mpFrom', root), note = $('#mpFromNote', root); if(!sel || !note) return;
    const [mode, id] = sel.value.split(':'), m = id && itemById(id);
    note.textContent = mode==='link' ? 'This trip follows the master list. You can untick restaurants you don\'t want, and add trip-only ones.' : mode==='copy' ? 'This trip gets its own copy. Later changes to the original don\'t reach it.' : 'You can add restaurants yourself, or link a master list later.';
    if(setTz && mode==='link' && m?.tz && $('#mpTz', root)) $('#mpTz', root).value = m.tz;
  }

  function templateView(it, root){
    const trips = tripsOf(it), n = own(it).length;
    root.innerHTML = `<div class="mp mp-tpl"><div class="mp-bar"><div class="mp-trip"><b>Master list</b><span>${plural(n, 'restaurant')} · ${trips.length ? 'used by ' + plural(trips.length, 'trip') : 'no trips use it yet'}</span></div><span class="spacer"></span>
      <label class="mp-tz"><span class="lbl">Destination time</span><select class="txt-in" data-mp-tz aria-label="Destination time">${TZS.map(([z, l]) => `<option value="${z}"${z===tzOf(it) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <button class="pill" data-mp-act="newtrip">${ICON.plus}New trip from this list</button></div>
      <p class="mp-usedby">${trips.length ? 'Trips using this list: ' + trips.map(t => `<a class="link" href="#i-${esc(t.id)}">${esc(t.name || 'Untitled')}</a>`).join(', ') + '. Edits here carry over to each of them; each trip can untick restaurants it doesn\'t want.' : 'Trips that use this list follow its changes, and each trip can untick restaurants it doesn\'t want.'}</p>
      ${listHTML(it, true)}</div>`;
    bind(it, root);
  }

  /* ---------- drag and drop ---------- */
  let sortables = [];
  function bind(it, root){
    sortables.forEach(s => { try{ s.destroy(); }catch(e){} }); sortables = [];
    if(!window.Sortable) return;
    const common = {animation:RM ? 0 : 150, delay:200, delayOnTouchOnly:true, touchStartThreshold:6, forceFallback:true, fallbackOnBody:true, fallbackClass:'dragging', fallbackTolerance:3,
      scroll:true, bubbleScroll:true, scrollSensitivity:TOUCH ? 56 : 44, scrollSpeed:9,
      onStart(){ S.dragging = true; document.body.classList.add('is-dragging', 'mp-dragging'); },
      onEnd(){ S.dragging = false; document.body.classList.remove('is-dragging', 'mp-dragging'); setTimeout(() => render(true), 0); setTimeout(() => document.dispatchEvent(new MouseEvent('click', {bubbles:true})), 0); }};
    const list = $('[data-shops]', root);
    if(list && !it.template) sortables.push(Sortable.create(list, {...common, group:{name:'meal', pull:'clone', put:true}, sort:false, draggable:'.mp-shop', filter:'.mp-none', ghostClass:'mp-ghost',
      onAdd(e){ const id = e.item.dataset.slot; e.item.remove(); if(id) removeSlot(it, id); }}));
    $$('.mp-slots', root).forEach(el => sortables.push(Sortable.create(el, {...common, group:{name:'meal', pull:true, put:true}, draggable:'.mp-chip', ghostClass:'mp-ghost', emptyInsertThreshold:40,
      onAdd(e){ const date = el.dataset.date, meal = el.dataset.meal, sid = e.item.dataset.shop, id = e.item.dataset.slot, i = e.newDraggableIndex ?? e.newIndex;
        e.item.remove(); if(sid) addSlot(it, sid, date, meal, i); else if(id) moveSlot(it, id, date, meal, i); },
      onUpdate(e){ const id = e.item.dataset.slot; if(id) moveSlot(it, id, el.dataset.date, el.dataset.meal, e.newDraggableIndex ?? e.newIndex); }})));
  }

  /* ---------- dialogs ---------- */
  const inp = (id, label, type, v, extra = '') => `<label class="field"><span class="lbl">${label}</span><input class="txt-in" id="${id}" type="${type}" value="${esc(v ?? '')}" ${extra}></label>`;
  const val = id => ($('#' + id)?.value || '').trim();
  function formModal({title, body, action, op, extra = '', cls = '', onSave, onClick}){
    const m = openModal(`<h2 id="mTitle">${esc(title)}</h2>${body}<div class="row-end${cls ? ' ' + cls : ''}">${extra}<button class="btn" data-x="no">Cancel</button><button class="pill" data-x="yes">${esc(action)}</button></div>`, {opener:op, wide:true});
    m.onclick = e => { if(onClick?.(e, m)) return; const x = e.target.closest('[data-x]'); if(!x) return; if(x.dataset.x==='yes'){ if(onSave()===false) return; } else if(x.dataset.x!=='no') return; closeModal(); };
    m.onkeydown = e => { if(e.key==='Enter' && e.target.matches('input:not([type=checkbox]):not([type=search])')){ e.preventDefault(); m.querySelector('[data-x="yes"]').click(); } };
    return m;
  }

  function shopModal(it, s, op){
    const isNew = !s; s = s ? clone(s) : {id:uid(), name:'', area:'', cuisine:'', kind:'walkin', link:'', maps:'', notes:'', rule:{type:'none'}};
    let kind = s.kind || 'walkin', rule = {type:'none', ...(s.rule || {})};
    /* a restaurant from a master list is edited in the master; a new one from a linked trip goes to the master unless you say "this trip only" */
    const linked = masterOf(it), owner = isNew ? null : (isOwn(it, s.id) || !linked ? it : linked); let dest = linked ? 'master' : 'here';
    const fromTrip = !isNew && !it.template && owner!==it;   /* a master restaurant opened from inside a trip */
    const ownerNote = () => isNew ? (linked ? `<div class="field"><span class="lbl" id="mdL">Add to</span><div class="seg full" role="group" aria-labelledby="mdL"><button data-dest="master" aria-pressed="${dest==='master'}">${esc(linked.name)}</button><button data-dest="here" aria-pressed="${dest==='here'}">This trip only</button></div><p class="note mp-rnote">${dest==='master' ? 'Goes in the master list, so your other trips can use it too.' : 'Stays in this trip and doesn\'t change the master list.'}</p></div>` : '')
      : owner!==it ? `<p class="mp-onote">Edits the <b>${esc(owner.name)}</b> master list. Every trip that uses it gets the change.</p>`
      : it.template && tripsOf(it).length ? `<p class="mp-onote">Used by ${plural(tripsOf(it).length, 'trip')}. Changes carry over to them.</p>` : '';
    const ruleBody = () => `
      <div class="field"><span class="lbl" id="mrL">Booking opens</span><div class="seg full" role="group" aria-labelledby="mrL">${[['none','Unknown'],['rolling','Days ahead'],['monthly','Monthly release'],['fixed','Set date']].map(([v, l]) => `<button data-rt="${v}" aria-pressed="${rule.type===v}">${l}</button>`).join('')}</div></div>
      ${rule.type==='rolling' ? `<div class="mp-two">${inp('mrDays', 'Days in advance', 'number', rule.days || 30, 'min="1" max="400" inputmode="numeric"')}${inp('mrTime', 'At (local time)', 'time', rule.time || '00:00')}</div>` : ''}
      ${rule.type==='monthly' ? `<div class="mp-three">${inp('mrDay', 'Day of the month', 'number', rule.day || 1, 'min="1" max="31" inputmode="numeric"')}${inp('mrTime', 'At (local time)', 'time', rule.time || '10:00')}<label class="field"><span class="lbl">Opens for</span><select class="txt-in" id="mrAhead">${AHEAD.map(([n, l]) => `<option value="${n}"${(+rule.ahead || 1)===n ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>` : ''}
      ${rule.type==='fixed' ? inp('mrAt', 'Opens on (local time)', 'datetime-local', rule.at || '') : ''}
      <p class="note mp-rnote" id="mrNote">${esc(ruleExample())}</p>`;
    const ruleExample = () => rule.type==='rolling' ? 'Like “Reservations open 60 days in advance.”' : rule.type==='monthly' ? 'Like “Reservations for the following month open on the 1st at 10:00 JST.”' : rule.type==='fixed' ? 'For one-off releases, such as a holiday menu.' : 'Paste the restaurant\'s rule below and press Read rule, or choose how it works.';
    const body = () => `
      ${ownerNote()}
      ${inp('msName', 'Name', 'text', s.name, 'placeholder="e.g. Sushi Saito" maxlength="80"')}
      <div class="mp-two">${inp('msArea', 'Area', 'text', s.area, 'placeholder="e.g. Ginza"')}${inp('msCui', 'Food', 'text', s.cuisine, 'placeholder="e.g. Sushi"')}</div>
      <div class="field"><span class="lbl" id="mkL">How to get in</span><div class="seg full" role="group" aria-labelledby="mkL"><button data-kind="walkin" aria-pressed="${kind!=='reserve'}">${IC_WALK}Walk-in</button><button data-kind="reserve" aria-pressed="${kind==='reserve'}">${IC_BOOK}Reservation</button></div></div>
      ${kind==='reserve' ? `${inp('msLink', 'Reservation link', 'url', s.link, 'placeholder="https://www.tablecheck.com/…" inputmode="url"')}
        <label class="field"><span class="lbl">Reservation rule (their wording)</span><textarea class="txt-in" id="msRuleTxt" rows="2" placeholder="e.g. Reservations for the following month open on the 1st of each month at 10:00 (JST)">${esc(rule.text || '')}</textarea></label>
        <div class="row-start"><button class="btn sm" data-x="parse">Read rule</button></div>
        <div id="mrBox">${ruleBody()}</div>` : ''}
      ${inp('msMaps', 'Map link', 'url', s.maps, 'placeholder="Google Maps link" inputmode="url"')}
      <label class="field"><span class="lbl">Notes</span><textarea class="txt-in" id="msNotes" rows="2">${esc(s.notes || '')}</textarea></label>
      ${fromTrip ? `<div class="mp-remove"><span class="lbl">Not wanted?</span><div class="mp-links"><button class="btn" data-x="leave">Leave out of this trip</button><button class="btn danger" data-x="del">Delete from master list…</button></div><p class="note">Leaving it out only affects this trip. Deleting removes it from the master list and every trip that uses it.</p></div>` : ''}`;
    const keep = () => { s.name = $('#msName') ? val('msName') : s.name; s.area = val('msArea'); s.cuisine = val('msCui'); s.maps = val('msMaps'); s.notes = $('#msNotes')?.value.trim() ?? s.notes;
      if($('#msLink')) s.link = val('msLink'); if($('#msRuleTxt')) rule.text = $('#msRuleTxt').value.trim(); readRule(); };
    const readRule = () => { if($('#mrDays')) rule.days = +val('mrDays') || ''; if($('#mrDay')) rule.day = +val('mrDay') || ''; if($('#mrTime')) rule.time = val('mrTime') || '00:00'; if($('#mrAhead')) rule.ahead = +val('mrAhead') || 1; if($('#mrAt')) rule.at = val('mrAt'); };
    const redraw = () => { keep(); const b = m.querySelector('.mp-sbody'); b.innerHTML = body(); };
    const m = formModal({title:isNew ? 'Add restaurant' : 'Edit restaurant', op, action:isNew ? 'Add' : 'Save',
      body:`<div class="mp-sbody">${body()}</div>`,
      extra:isNew || fromTrip ? '' : `<button class="btn danger grow" data-x="del">Delete</button>`,
      onClick(e){
        const k = e.target.closest('[data-kind]'); if(k){ kind = k.dataset.kind; redraw(); return true; }
        const dd = e.target.closest('[data-dest]'); if(dd){ dest = dd.dataset.dest; redraw(); return true; }
        const r = e.target.closest('[data-rt]'); if(r){ keep(); rule.type = r.dataset.rt; $('#mrBox').innerHTML = ruleBody(); return true; }
        const x = e.target.closest('[data-x]');
        if(x?.dataset.x==='parse'){ keep(); const p = parseRule(rule.text); if(p){ Object.assign(rule, p); $('#mrBox').innerHTML = ruleBody(); $('#mrNote').textContent = 'Read from the text: ' + ruleText(it, {rule}) + '. Check it looks right.'; } else { $('#mrNote').textContent = 'Couldn\'t read a rule from that text. Choose how it works above.'; } return true; }
        if(x?.dataset.x==='leave'){ closeModal(); leaveOut(it, s); return true; }
        if(x?.dataset.x==='del'){ closeModal(); deleteShop(s, owner, op); return true; }
        return false;
      },
      onSave(){ keep(); if(!s.name){ $('#msName').focus(); return false; }
        s.kind = kind; s.rule = kind==='reserve' ? rule : {type:'none'};
        const tgt = isNew ? (dest==='master' && linked ? linked : it) : owner;
        const list = clone(own(fresh(tgt))); const i = list.findIndex(y => y.id===s.id); if(i < 0) list.push(s); else list[i] = s;
        save(tgt, {shops:list}, isNew ? `Added ${s.name}${tgt!==it ? ' to ' + tgt.name : ''}` : `Saved ${s.name}`); }});
    requestAnimationFrame(() => { if(isNew) $('#msName')?.focus(); });
  }

  function slotModal(it, id, op){
    const f = findSlot(plan(it), id); if(!f) return; const sl = clone(f.c[f.i]); const s = shopOf(it, sl.sid);
    if(!s) return formModal({title:'Missing restaurant', op, action:'Close',
      body:`<p class="note">${esc(dayLabel(f.date))} · ${esc(MEAL_NAME[f.meal])}. This meal points at a restaurant that isn't in this trip's list. Its master list may have been deleted, or it wasn't in the file you imported.</p>`,
      extra:`<button class="btn danger grow" data-x="rm">Take off this meal</button>`,
      onClick(e){ if(e.target.closest('[data-x="rm"]')){ closeModal(); removeSlot(it, id); return true; } return false; }, onSave(){} });
    const tz = tzOf(it), x = state(it, s, sl, f.date), o = s.kind==='reserve' ? opensAt(it, s, f.date) : null;
    const opens = o ? `<p class="mp-open ms-${x.k}"><b>${o <= Date.now() ? 'Booking is open' : 'Booking opens ' + esc(whenText(o, tz)) + ' ' + esc(abbr(tz))}</b>${o > Date.now() ? `<span>${esc(relText((o - Date.now()) / 864e5))} · ${esc(whenText(o, localTz))} your time</span>` : ''}${s.rule?.text ? `<span class="mp-rt">“${esc(s.rule.text)}”</span>` : ''}</p>`
      : s.kind==='reserve' ? `<p class="mp-open ms-none"><b>No reservation rule yet</b><span>Add one to the restaurant to see when booking opens.</span></p>` : '';
    formModal({title:s.name, op, action:'Save',
      body:`<p class="note">${esc(dayLabel(f.date))} · ${esc(MEAL_NAME[f.meal])} · ${esc([s.area, s.cuisine].filter(Boolean).join(' · ') || kindWord(s))}</p>
        ${opens}
        ${s.kind==='reserve' ? `<label class="mp-check"><input type="checkbox" id="mlBooked" ${sl.booked ? 'checked' : ''}><span>Booked</span></label>
          <div class="mp-two">${inp('mlTime', `Reservation time (${esc(abbr(tz))})`, 'time', sl.time)}${inp('mlRef', 'Confirmation number', 'text', sl.ref)}</div>` : ''}
        <label class="field"><span class="lbl">Notes</span><textarea class="txt-in" id="mlNote" rows="2" placeholder="e.g. Omakase course, card required">${esc(sl.note || '')}</textarea></label>
        <div class="mp-links">${s.link ? `<a class="btn" href="${esc(s.link)}" target="_blank" rel="noopener">Open reservation page</a>` : ''}${s.maps ? `<a class="btn" href="${esc(s.maps)}" target="_blank" rel="noopener">Map</a>` : ''}<button class="btn" data-x="shop">Edit restaurant</button></div>`,
      extra:`<button class="btn danger grow" data-x="rm">Take off this meal</button>`,
      onClick(e){ const b = e.target.closest('[data-x]'); if(!b) return false;
        if(b.dataset.x==='rm'){ closeModal(); removeSlot(it, id); return true; }
        if(b.dataset.x==='shop'){ closeModal(); shopModal(it, s, op); return true; } return false; },
      onSave(){ const booked = !!$('#mlBooked')?.checked, time = val('mlTime'), ref = val('mlRef'), note = $('#mlNote').value.trim();
        editPlan(it, P => { const g = findSlot(P, id); if(!g) return false; Object.assign(g.c[g.i], {booked, time, ref, note}); }, booked && !sl.booked ? `Booked ${s.name}` : `Saved ${s.name}`); }});
  }

  function tripModal(it, op){
    formModal({title:'Trip dates', op, action:'Save',
      body:`<div class="mp-three">${inp('mpStart', 'First day', 'date', it.start)}${inp('mpEnd', 'Last day', 'date', it.end)}<label class="field"><span class="lbl">Destination time</span><select class="txt-in" id="mpTz">${TZS.map(([z, l]) => `<option value="${z}"${z===tzOf(it) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>
        <p class="note">Meals planned on days outside the new dates are kept, and come back if you move the dates back.</p>`,
      onSave(){ const a = val('mpStart'), b = val('mpEnd'); if(!a || !b || b < a){ $('#mpEnd').focus(); return false; } save(it, {start:a, end:b, tz:$('#mpTz').value}, 'Trip dates saved'); }});
  }

  /* phone: tap + in a meal to pick a restaurant */
  function pickModal(it, date, meal, op){
    const uses = {}; slotsOf(it).forEach(x => (uses[x.sl.sid] ||= []).push(x));
    const list = [...shops(it)].sort((a, b) => (!!uses[a.id] - !!uses[b.id]) || (a.name || '').localeCompare(b.name || ''));
    const m = openModal(`<h2 id="mTitle">${esc(MEAL_NAME[meal])} · ${esc(dayLabel(date))}</h2>
      <input class="txt-in mp-q" type="search" id="mpPickQ" placeholder="Search restaurants" autocomplete="off" aria-label="Search restaurants">
      <div class="mp-pick" role="list">${list.map(s => `<button class="mp-shop${uses[s.id] ? ' is-used' : ''}" role="listitem" data-pick="${esc(s.id)}" data-text="${esc([s.name, s.area, s.cuisine].join(' ').toLowerCase())}">${kindIcon(s)}<span class="mp-st"><b>${esc(s.name)}</b><span>${esc([s.area, s.cuisine].filter(Boolean).join(' · ') || kindWord(s))}${uses[s.id] ? ' · planned ' + plural(uses[s.id].length, 'time') : ''}</span></span></button>`).join('') || '<p class="mp-none">No restaurants yet.</p>'}</div>
      <div class="row-end"><button class="btn" data-x="new">${ICON.plus}New restaurant</button><button class="btn" data-x="no">Close</button></div>`, {opener:op, wide:true});
    m.oninput = e => { if(e.target.id==='mpPickQ'){ const q = e.target.value.trim().toLowerCase(); $$('[data-pick]', m).forEach(b => { b.hidden = !!q && !b.dataset.text.includes(q); }); } };
    m.onclick = e => { const p = e.target.closest('[data-pick]'); if(p){ closeModal(); addSlot(it, p.dataset.pick, date, meal); return; }
      const x = e.target.closest('[data-x]'); if(!x) return; closeModal(); if(x.dataset.x==='new') shopModal(it, null, op); };
  }

  function copyShops(list){ return list.map(s => ({...clone(s), id:uid()})); }
  /* [item, promise] - the promise resolves true once the write succeeded (false when it failed and was rolled back) */
  function createMeal(name, extra, folderId = ''){ const it = {...buildItem('meal', name, folderId), ...extra}; return [it, docSet('items', it)]; }
  const newMealItem = (name, extra, folderId = '') => createMeal(name, extra, folderId)[0];

  /* From a trip: leave a master restaurant out of this trip only (the master and other trips are untouched; meals already planned there stay in the plan) */
  function leaveOut(it, s){
    const f = fresh(it), n = planCount(f, s.id);
    save(it, {skip:[...new Set([...(f.skip || []), s.id])]}, `Left ${s.name || 'restaurant'} out of this trip${n ? '. Its ' + plural(n, 'planned meal') + (n===1 ? ' stays' : ' stay') + ' in the plan' : ''}`);
  }

  /* Delete a restaurant. From a master list that takes it out of every trip that uses it (always confirmed, with a warning for planned meals, and Undo).
     A trip that holds its own copy of the restaurant keeps it and its planned meals. */
  async function deleteShop(s, owner, op){
    const users = owner.template ? tripsOf(owner) : [], trips = owner.template ? users.filter(t => !isOwn(t, s.id)) : [owner];
    const hits = trips.map(t => ({t, n:planCount(fresh(t), s.id)})).filter(h => h.n), total = hits.reduce((a, h) => a + h.n, 0);
    if(owner.template){
      const ok = await confirmModal({title:`Delete ${s.name || 'restaurant'} from “${owner.name || 'the master list'}”?`,
        body:`${users.length ? `This removes it from the master list, so it goes from ${plural(users.length, 'trip')} that use${users.length===1 ? 's' : ''} it too.` : 'This removes it from the master list.'}${hits.length ? ` It's planned in ${plural(total, 'meal')}: ${hits.map(h => plural(h.n, 'meal') + ' in ' + esc(h.t.name || 'Untitled')).join(', ')}. Those meals come off the plan.` : ''} You can undo for a few seconds.`, action:'Delete restaurant', opener:op});
      if(!ok) return;
    }
    const befores = [], patch = (t, p) => { const f = fresh(t), b = {}; for(const k of Object.keys(p)) b[k] = clone(f[k] ?? (k==='plan' ? {} : ['shops','skip','meals'].includes(k) ? [] : '')); befores.push([f.id, b]); docPatch('items', f.id, p); };
    patch(owner, {shops:own(fresh(owner)).filter(y => y.id!==s.id)});
    trips.forEach(t => { const f = fresh(t); if(planCount(f, s.id)) patch(f, {plan:stripShops(plan(f), new Set([s.id]))}); if(owner.template && (f.skip || []).includes(s.id)) patch(f, {skip:f.skip.filter(x => x!==s.id)}); });
    render(true);
    toast(`Deleted ${s.name || 'restaurant'}${total ? ' and ' + plural(total, 'planned meal') : ''}`, () => { befores.reverse().forEach(([id, b]) => docPatch('items', id, b)); });
  }

  /* "Choose restaurants": tick the master's restaurants this trip should use */
  function chooseModal(it, op, off0){
    const m = masterOf(it); if(!m) return fromModal(it, op);
    const before = skipOf(fresh(it)), ids = new Set(own(m).map(s => s.id)); const off = new Set(off0 || [...before].filter(id => ids.has(id))); let q = '';   /* off0: the unticks so far, when coming back from the "planned" prompt */
    const vis = () => own(m).filter(s => !q || [s.name, s.area, s.cuisine].join(' ').toLowerCase().includes(q));
    const groups = () => { const g = new Map(); vis().forEach(s => { const k = cuKey(s); if(!g.has(k)) g.set(k, {l:(s.cuisine || '').trim() || 'Other', a:[]}); g.get(k).a.push(s); });
      return [...g.entries()].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1) || a[0].localeCompare(b[0])).map(x => x[1]); };
    const list = () => groups().map(g => `<div class="mp-grp" role="group" aria-label="${esc(g.l)}"><h3>${esc(g.l)} <span>${g.a.filter(s => !off.has(s.id)).length} of ${g.a.length}</span></h3>${g.a.sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(s => { const n = planCount(it, s.id);
      return `<label class="mp-ck"><input type="checkbox" data-ck="${esc(s.id)}"${off.has(s.id) ? '' : ' checked'}><span class="mp-st"><b>${esc(s.name)}</b><span>${esc([s.area, kindWord(s)].filter(Boolean).join(' · '))}</span></span>${n ? `<em class="mp-pl">Planned ${n === 1 ? 'once' : n + ' times'}</em>` : ''}</label>`; }).join('')}</div>`).join('') || '<p class="mp-none">No restaurants match.</p>';
    const count = () => `${own(m).length - off.size} of ${own(m).length} restaurants on this trip`;
    const mm = formModal({title:`Restaurants for ${it.name || 'this trip'}`, op, action:'Save',
      body:`<p class="note">From <b>${esc(m.name)}</b>. Untick the ones you don't want on this trip. They stay in the master list.</p>
        <input class="txt-in mp-q" type="search" id="mpChQ" placeholder="Search restaurants" autocomplete="off" aria-label="Search restaurants">
        <div class="mp-chbar"><span id="mpChN" role="status">${count()}</span><span class="spacer"></span><button class="btn sm" data-x="all">Select all</button><button class="btn sm" data-x="none">Select none</button></div>
        <div class="mp-choose" id="mpChL">${list()}</div>`,
      onClick(e){ const x = e.target.closest('[data-x]'); const sync = () => { $('#mpChL').innerHTML = list(); $('#mpChN').textContent = count(); };
        if(x?.dataset.x==='all'){ vis().forEach(s => off.delete(s.id)); sync(); return true; }
        if(x?.dataset.x==='none'){ vis().forEach(s => off.add(s.id)); sync(); return true; }
        const c = e.target.closest('[data-ck]'); if(c){ setTimeout(() => { if(c.checked) off.delete(c.dataset.ck); else off.add(c.dataset.ck); $('#mpChN').textContent = count(); const h = c.closest('.mp-grp')?.querySelector('h3 span'); if(h){ const a = [...c.closest('.mp-grp').querySelectorAll('[data-ck]')]; h.textContent = `${a.filter(z => z.checked).length} of ${a.length}`; } }, 0); return false; }
        return false; },
      onSave(){
        const f = fresh(it), now = [...off], newly = now.filter(id => !before.has(id) && planCount(f, id));
        const apply = (strip) => { const patch = {skip:now}; if(strip) patch.plan = stripShops(plan(f), new Set(newly)); save(it, patch, strip ? `Updated restaurants and took ${plural(newly.reduce((a, id) => a + planCount(f, id), 0), 'meal')} off the plan` : 'Restaurants updated'); };
        if(!newly.length){ apply(false); return; }
        closeModal();
        const names = newly.map(id => { const s = shopOf(f, id); return `${esc(s?.name || 'Restaurant')} (${planCount(f, id)})`; }).join(', ');
        const d = openModal(`<h2 id="mTitle">Some of these are planned</h2><p class="note">${names} ${newly.length===1 ? 'is' : 'are'} in this trip's meal plan. You can keep those meals in the plan, or take them off.</p>
          <div class="row-end mp-stack"><button class="btn" data-x="no">Back</button><button class="btn danger" data-x="strip">Take them off the plan</button><button class="pill" data-x="keep" autofocus>Keep those meals</button></div>`, {opener:op, wide:true});
        d.onclick = e => { const x = e.target.closest('[data-x]'); if(!x) return; closeModal(); if(x.dataset.x==='keep') apply(false); else if(x.dataset.x==='strip') apply(true); else chooseModal(it, op, off); };
        return false; }});
    mm.oninput = e => { if(e.target.id==='mpChQ'){ q = e.target.value.trim().toLowerCase(); $('#mpChL').innerHTML = list(); } };
  }

  /* "Restaurants from": link to a master list, or none */
  function fromModal(it, op){
    const f0 = fresh(it), cur = masterOf(f0)?.id || '', ms = mastersList(); let pick = cur;
    const rad = (v, l, sub) => `<label class="mp-ck mp-rad"><input type="radio" name="mpSrc" value="${esc(v)}"${v===cur ? ' checked' : ''}><span class="mp-st"><b>${esc(l)}</b><span>${esc(sub)}</span></span></label>`;
    const mm = formModal({title:'Restaurants from', op, action:'Save', cls:'mp-stack',
      body:`${f0.src && !cur ? '<p class="mp-warn"><span>The master list this trip used isn\'t here any more. Pick another, or keep this trip\'s own restaurants.</span></p>' : ''}
        <p class="note">A master list holds your restaurants for a country. Trips that use it follow its changes and can leave restaurants out.</p>
        <div class="mp-choose mp-radios" role="radiogroup" aria-label="Master list">${ms.map(o => rad(o.id, o.name, `${plural(own(o).length, 'restaurant')} · ${tripsOf(o).length ? 'used by ' + plural(tripsOf(o).length, 'trip') : 'no trips yet'}`)).join('')}
        ${rad('', 'This trip only', cur ? 'Keeps a copy of the restaurants you chose, so your plan stays as it is.' : 'This trip has its own list of restaurants.')}</div>`,
      extra:`<button class="btn" data-x="new">New master list…</button>${cur ? '<button class="btn" data-x="choose">Choose restaurants…</button>' : ''}`,
      onClick(e){ const x = e.target.closest('[data-x]');
        if(x?.dataset.x==='choose'){ closeModal(); chooseModal(it, op); return true; }
        if(x?.dataset.x==='new'){ closeModal(); promptModal({title:'New master list', label:'List name', value:'', placeholder:'e.g. Japan restaurants', action:'Create list', opener:op}).then(n => { if(n) newMaster(it, n, c => `Created “${n}” with ${plural(c, 'restaurant')} from this trip. This trip now uses it.`); }); return true; }
        return false; },
      onSave(){
        const v = $('input[name="mpSrc"]:checked', mm)?.value ?? cur; if(v===cur && !(v==='' && fresh(it).src)) return;
        const f = fresh(it), old = masterOf(f), patch = {src:v, skip:[]};
        if(old){   /* restaurants this trip used from the old list come along, so the plan stays valid */
          const k = skipOf(f), keep = own(old).filter(s => !isOwn(f, s.id) && (v==='' ? (!k.has(s.id) || planCount(f, s.id)) : planCount(f, s.id)));
          if(keep.length) patch.shops = [...own(f), ...clone(keep)];
        }
        const nmItem = v && itemById(v);   /* linking: the trip's own copies of restaurants the master has are dropped, so nothing shows twice */
        if(nmItem){ const ids = new Set(own(nmItem).map(x => x.id)), list = (patch.shops || own(f)).filter(x => !ids.has(x.id)); if(list.length !== (patch.shops || own(f)).length) patch.shops = list; }
        const nm = v && itemById(v)?.name; save(it, patch, v ? `Using ${nm}` : old ? 'Restaurants copied into this trip' : 'This trip now uses its own restaurants'); }});
  }

  /* Create a master list from this trip and link the trip to it (same restaurant ids, so the plan stays valid):
     the old master's ticked restaurants (plus any it has planned) and the trip's own ones go into the new list.
     The master is written first; the trip is only changed once that succeeded. */
  async function newMaster(it, n, msg){
    const f = fresh(it), old = masterOf(f), k = skipOf(f);
    const seed = old ? own(old).filter(s => !isOwn(f, s.id) && (!k.has(s.id) || planCount(f, s.id))) : [];
    const byId = new Map([...seed, ...own(f)].map(s => [s.id, clone(s)])), moved = new Set(own(f).map(s => s.id));
    const skipNew = seed.filter(s => k.has(s.id)).map(s => s.id);   /* planned but unticked here: still unticked */
    const [t, wrote] = createMeal(n, {template:true, tz:tzOf(f), shops:[...byId.values()]}, f.folderId || ''); render(true);
    if(await wrote !== true) return;
    const g = fresh(it), before = {shops:clone(own(g)), src:g.src || '', skip:clone(g.skip || [])};
    if(await docPatch('items', g.id, {shops:own(g).filter(s => !moved.has(s.id)), src:t.id, skip:skipNew}) !== true){ docDel('items', t.id); render(true); return; }
    render(true);
    toast(msg(byId.size), async () => { if(await docPatch('items', g.id, before) === true) docDel('items', t.id); render(true); });
  }
  const makeMaster = (it, op) => promptModal({title:'Make a master list', label:'List name', value:((fresh(it).name || 'Trip').replace(/\s*\d{4}$/, '')).trim() + ' restaurants', action:'Create master list', opener:op})
    .then(n => { if(n) newMaster(it, n, c => `Made “${n}” from ${plural(c, 'restaurant')}. This trip now uses it.`); });

  /* Deleting a master: every trip that uses it first keeps its own copy of the restaurants it needs (used by deleteItem in core.js) */
  function detach(m){
    return tripsOf(m).map(t => { const k = skipOf(t), keep = own(m).filter(s => !isOwn(t, s.id) && (!k.has(s.id) || planCount(t, s.id)));
      return {id:t.id, name:t.name, patch:{shops:[...own(t), ...clone(keep)], src:'', skip:[]}, before:{shops:clone(own(t)), src:t.src || '', skip:clone(t.skip || [])}}; });
  }

  /* ---------- events ---------- */
  function click(e, it){
    const a = e.target.closest('[data-mp-act]');
    if(a){ const v = a.dataset.mpAct;
      if(v==='addshop') return shopModal(it, null, a);
      if(v==='trip') return tripModal(it, a);
      if(v==='list'){ const l = $('.mp-list'); l?.classList.toggle('open'); u(it).open = !!l?.classList.contains('open'); a.setAttribute('aria-expanded', String(u(it).open)); if(u(it).open) l.scrollIntoView({block:'start', behavior:RM ? 'auto' : 'smooth'}); return; }
      if(v==='from') return fromModal(it, a);
      if(v==='choose') return chooseModal(it, a);
      if(v==='master') return makeMaster(it, a);
      if(v==='dropmissing'){ const n = missingCount(fresh(it)); if(!n) return; return editPlan(it, P => { for(const d of Object.values(P)) for(const [k] of MEALS) if(d[k]) d[k] = d[k].filter(x => shopOf(fresh(it), x.sid)); }, `Took ${plural(n, 'missing meal')} off the plan`); }
      if(v==='newtrip'){ promptModal({title:'New trip', label:'Trip name', value:'', placeholder:'e.g. Japan 2027', action:'Create trip', opener:a}).then(n => { if(!n) return;
        const t = newMealItem(n, {tz:tzOf(it), src:fresh(it).id, skip:[]}, fresh(it).folderId || ''); go('i-' + t.id); }); return; }
      if(v==='setup'){ const s0 = val('mpStart'), e0 = val('mpEnd'); if(!s0){ $('#mpStart').focus(); return; } if(!e0 || e0 < s0){ $('#mpEnd').focus(); return toast('The last day must be on or after the first day'); }
        if(dayDiff(e0) - dayDiff(s0) > 89) return toast('Trips can be up to 90 days');
        const [mode, sid] = ($('#mpFrom')?.value || '').split(':'), src = sid && itemById(sid);
        save(it, {start:s0, end:e0, tz:$('#mpTz').value, ...(mode==='link' && src ? {src:src.id, skip:[], ...(own(it).some(x => own(src).some(y => y.id===x.id)) ? {shops:own(it).filter(x => !own(src).some(y => y.id===x.id))} : {})} : mode==='copy' && src ? {src:'', skip:[], shops:copyShops(shops(src))} : $('#mpFrom') ? {src:'', skip:[]} : {})}, 'Trip set up'); return; }
    }
    const mb = e.target.closest('[data-mp-meal]'); if(mb){ const k = mb.dataset.mpMeal, cur = shown(it).map(x => x[0]), next = cur.includes(k) ? cur.filter(x => x!==k) : MEALS.map(x => x[0]).filter(x => x===k || cur.includes(x));
      if(!next.length) return toast('Keep at least one meal showing'); save(it, {meals:next}); restoreFocus(`[data-mp-meal="${k}"]`); return; }
    const f = e.target.closest('[data-mp-f]'); if(f){ u(it).f = f.dataset.mpF; render(true); restoreFocus(`[data-mp-f="${f.dataset.mpF}"]`); return; }
    const ed = e.target.closest('[data-edit-shop]'); if(ed){ const s = shopOf(it, ed.dataset.editShop); if(s) shopModal(it, s, ed); return; }
    const ad = e.target.closest('[data-add]'); if(ad){ const [d, m] = ad.dataset.add.split('|'); if(!shops(it).length) return shopModal(it, null, ad); return pickModal(it, d, m, ad); }
    const ch = e.target.closest('[data-slot]'); if(ch && ch.closest('.mp-grid')){ slotModal(it, ch.dataset.slot, ch); return; }
  }
  function input(e, it){
    if(e.target.id==='mpFrom') return fromNote(document, true);
    if(e.target.matches('[data-mp-tz]')) return save(it, {tz:e.target.value}, 'Destination time saved');
    if(e.target.matches('[data-mp-q],[data-mp-c]')){ if(e.target.matches('[data-mp-c]')) u(it).c = e.target.value; else u(it).q = e.target.value; const box = $('[data-shops]'); if(!box) return;
      const tmp = document.createElement('div'); tmp.innerHTML = listHTML(it, !!e.target.closest('.wide')); box.innerHTML = tmp.querySelector('[data-shops]').innerHTML; }
  }
  function keydown(e, it){
    const ch = e.target.closest?.('[data-slot]');
    if(ch && (e.key==='Enter' || e.key===' ')){ e.preventDefault(); slotModal(it, ch.dataset.slot, ch); return; }
    if(ch && (e.key==='Delete' || e.key==='Backspace')){ e.preventDefault(); removeSlot(it, ch.dataset.slot); return; }
  }

  /* ---------- outside this page ---------- */
  /* bookings that need you: open now, or opening within 7 days (for Home and the sidebar count) */
  function alerts(it){
    if(it.template) return [];
    return slotsOf(it).map(x => { const s = shopOf(it, x.sl.sid); const st = s && state(it, s, x.sl, x.date); return st && (st.k==='open' || st.k==='soon') ? {...x, s, st} : null; }).filter(Boolean)
      .sort((a, b) => (a.st.o || 0) - (b.st.o || 0));
  }
  function homeRows(){
    const out = [];
    for(const it of S.items.filter(i => i.type==='meal' && !i.template)) for(const x of alerts(it)){
      const n = x.st.k==='open' ? 0 : Math.max(0, dayDiff(ymd(new Date(x.st.o))));
      out.push({kind:'row', date:x.st.k==='open' ? today() : ymd(new Date(x.st.o)), n, title:(x.st.k==='open' ? 'Book ' : 'Booking opens: ') + x.s.name,
        what:`${dayLabel(x.date)} ${MEAL_NAME[x.meal].toLowerCase()}` + (x.st.k==='soon' ? ` · ${whenText(x.st.o, tzOf(it))} ${abbr(tzOf(it))}` : ''), item:it, coll:it});
    }
    return out;
  }
  const openCount = it => alerts(it).filter(x => x.st.k==='open').length;

  return {wide:true, render:view, click, input, keydown, homeRows, openCount, detach, parseRule, opensAt, newShortcut(it, op){ shopModal(it, null, op); }, focusStart(){}};
})();
