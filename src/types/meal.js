/* ============================================================
   Meal planner (beta.22): one planner holds every trip and one master list of restaurants.
   item = {type:'meal', v:3,
           shops:[{id, name, country, city, area, cuisine, kind:'walkin'|'reserve', link, maps, notes,
                   rule:{type:'none'|'rolling'|'monthly'|'fixed', days, day, ahead, time, at, text}}],
           trips:[{id, name, start:'YYYY-MM-DD', end:'YYYY-MM-DD', tz, meals:['b','l','d'],
                   cities:['japan|tokyo', …], skip:[shop ids left out], plan:{'YYYY-MM-DD':{b:[slot], l:[slot], d:[slot]}}}]}
   slot = {id, sid (shop id), booked:bool, time:'HH:MM', ref, note}
   - The master list is grouped by country and city. A trip picks the cities it visits (trip.cities, lower-case
     "country|city" keys; "japan|" is Japan with no city yet) and can untick restaurants in them (trip.skip).
   - Plans point at shop ids. shopOf() looks in the whole master list, so a meal planned at a restaurant that was
     later left out still shows; one whose restaurant was deleted shows as "Missing restaurant".
   - Reservation rules follow how TableCheck pages word them:
       rolling  "Reservations open 60 days in advance (at 00:00)"
       monthly  "Reservations for the following month open on the 1st at 10:00" (ahead 1 = following month…)
       fixed    a known opening date and time
     From the rule and the planned day, the app works out when booking opens, in the trip's local time.
   - Days can be dragged: the plans shift and the dates stay (moving Day 5 to Day 2 moves Days 2–4 down a day).
   - Older pages (one item per trip, plus "master list" items) are combined into one planner by migrate().
   ============================================================ */
TYPE_VIEWS.meal = (() => {
  const MEALS = [['b','Breakfast'], ['l','Lunch'], ['d','Dinner']];
  const MEAL_NAME = Object.fromEntries(MEALS);
  const TZS = [['Asia/Tokyo','Japan'], ['Asia/Seoul','South Korea'], ['Asia/Taipei','Taiwan'], ['Asia/Hong_Kong','Hong Kong'], ['Asia/Shanghai','China'], ['Asia/Singapore','Singapore'],
    ['Asia/Bangkok','Thailand'], ['Asia/Ho_Chi_Minh','Vietnam'], ['Asia/Jakarta','Indonesia (Jakarta)'], ['Asia/Makassar','Bali'], ['Australia/Adelaide','Adelaide'], ['Australia/Sydney','Sydney / Melbourne'],
    ['Australia/Brisbane','Brisbane'], ['Australia/Perth','Perth'], ['Pacific/Auckland','New Zealand'], ['Pacific/Honolulu','Hawaii'], ['America/Los_Angeles','US Pacific'], ['America/New_York','US Eastern'],
    ['Europe/London','UK'], ['Europe/Paris','France / Central Europe'], ['Europe/Rome','Italy']];
  /* the country each destination time zone belongs to, and the time zone a country's restaurants use for their rules */
  const TZ_COUNTRY = {'Asia/Tokyo':'Japan', 'Asia/Seoul':'South Korea', 'Asia/Taipei':'Taiwan', 'Asia/Hong_Kong':'Hong Kong', 'Asia/Shanghai':'China', 'Asia/Singapore':'Singapore',
    'Asia/Bangkok':'Thailand', 'Asia/Ho_Chi_Minh':'Vietnam', 'Asia/Jakarta':'Indonesia', 'Asia/Makassar':'Indonesia', 'Australia/Adelaide':'Australia', 'Australia/Sydney':'Australia',
    'Australia/Brisbane':'Australia', 'Australia/Perth':'Australia', 'Pacific/Auckland':'New Zealand', 'Pacific/Honolulu':'USA', 'America/Los_Angeles':'USA', 'America/New_York':'USA',
    'Europe/London':'UK', 'Europe/Paris':'France', 'Europe/Rome':'Italy'};
  const COUNTRY_TZ = {}; for(const [z, c] of Object.entries(TZ_COUNTRY)) COUNTRY_TZ[c.toLowerCase()] ||= z;
  const CITIES = ['Tokyo','Kyoto','Osaka','Nara','Kobe','Yokohama','Sapporo','Fukuoka','Nagoya','Hiroshima','Kanazawa','Hakone','Nikko','Okinawa','Seoul','Busan','Taipei','Bangkok','Singapore','Hanoi','Hoi An','Da Nang','Ho Chi Minh City','Saigon','Paris','London','Rome'];
  const AHEAD = [[1,'the following month'], [2,'the month after next'], [3,'3 months ahead']];
  const NEW = '__new';

  /* ---------- the item ---------- */
  const shopsOf = it => it.shops || [];
  const tripsOf = it => it.trips || [];
  const plan = t => t?.plan || {};
  const norm = x => (x || '').trim().toLowerCase();
  const keyOf = s => norm(s.country) + '|' + norm(s.city);
  const shopOf = (it, id) => shopsOf(it).find(s => s.id===id);
  const tzOf = t => t?.tz || 'Asia/Tokyo';
  const shopTz = s => COUNTRY_TZ[norm(s.country)] || 'Asia/Tokyo';
  const tripCountry = t => TZ_COUNTRY[tzOf(t)] || '';
  /* the restaurants a trip uses: the master's restaurants in the trip's cities, less the ones left out */
  const tripShopsIn = (list, t) => { const c = new Set(t?.cities || []), k = new Set(t?.skip || []); return list.filter(s => c.has(keyOf(s)) && !k.has(s.id)); };
  const tripShops = (it, t) => tripShopsIn(shopsOf(it), t);
  const shown = t => { const k = (t.meals || []).filter(x => MEAL_NAME[x]); return MEALS.filter(([x]) => k.includes(x) || !k.length); };
  const planCount = (t, sid) => { let n = 0; for(const m of Object.values(plan(t))) for(const [k] of MEALS) n += (m?.[k] || []).filter(x => x.sid===sid).length; return n; };
  const stripShops = (P, ids) => { const P2 = clone(P); for(const d of Object.keys(P2)){ for(const [k] of MEALS) if(P2[d][k]){ P2[d][k] = P2[d][k].filter(x => !ids.has(x.sid)); if(!P2[d][k].length) delete P2[d][k]; } if(!Object.keys(P2[d]).length) delete P2[d]; } return P2; };
  const missingCount = (it, t) => { let n = 0; for(const m of Object.values(plan(t))) for(const [k] of MEALS) n += (m?.[k] || []).filter(x => !shopOf(it, x.sid)).length; return n; };
  const fresh = it => itemById(it.id) || it;
  const ui = {};
  const u = it => ui[it.id] ||= {q:'', f:'all', c:'', mq:'', mf:'all', mc:'', view:'trip', trip:ls.get('lo.mp.trip.' + it.id, '')};
  const p2 = n => String(n).padStart(2, '0');
  /* focus survives the re-render that follows a save (the store's change event renders again a moment later) */
  const refocus = sel => { restoreFocus(sel); setTimeout(() => restoreFocus(sel), 80); };

  /* cities: labels as you typed them, grouped by country */
  const KEY_NONE = '|';
  function cityLabel(it, key){
    const s = shopsOf(it).find(x => keyOf(x)===key); const [c, ci] = key.split('|');
    const cap = w => w.replace(/\b\w/g, m => m.toUpperCase());
    return {country:s ? (s.country || '').trim() : cap(c), city:s ? (s.city || '').trim() : cap(ci)};
  }
  const cityName = (it, key) => { const l = cityLabel(it, key); return l.city || (l.country ? l.country + ' · no city yet' : 'No country or city yet'); };
  /* [{country, key (lower-case country), cities:[{key, city, shops}]}] for the given restaurants, plus extra city keys (chosen cities with no restaurants yet) */
  function byCountry(it, list, extra = []){
    const C = new Map();
    const add = (key, s) => { const [c] = key.split('|'); if(!C.has(c)) C.set(c, {key:c, country:cityLabel(it, key).country, cities:new Map()});
      const g = C.get(c); if(!g.cities.has(key)) g.cities.set(key, {key, city:cityLabel(it, key).city, shops:[]}); if(s) g.cities.get(key).shops.push(s); };
    list.forEach(s => add(keyOf(s), s)); extra.forEach(k => add(k));
    const last = (a, b) => (a ? 0 : 1) - (b ? 0 : 1);
    return [...C.values()].sort((a, b) => last(a.key, b.key) || a.country.localeCompare(b.country))
      .map(g => ({...g, cities:[...g.cities.values()].sort((a, b) => last(a.city, b.city) || a.city.localeCompare(b.city))}));
  }

  /* which trip is showing: your last choice on this device, else the trip on now or next, else the latest */
  function curTrip(it){
    const T = tripsOf(it), U = u(it); if(!T.length) return null;
    const t = T.find(x => x.id===U.trip); if(t) return t;
    const td = ymd(new Date()), by = [...T].sort((a, b) => (a.start || '').localeCompare(b.start || ''));
    return by.find(x => x.end && x.end >= td) || by[by.length - 1];
  }
  const pickTrip = (it, id) => { u(it).trip = id; ls.set('lo.mp.trip.' + it.id, id); };

  /* ---------- dates and time zones ---------- */
  const addDays = (s, n) => { const [y,m,d] = s.split('-').map(Number); const t = new Date(Date.UTC(y, m-1, d + n)); return t.getUTCFullYear()+'-'+p2(t.getUTCMonth()+1)+'-'+p2(t.getUTCDate()); };
  const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  function tripDays(t){
    if(!t?.start || !t.end || t.end < t.start) return [];
    const out = []; for(let d = t.start; d <= t.end && out.length < 90; d = addDays(d, 1)) out.push(d); return out;
  }
  const dow = s => { const [y,m,d] = s.split('-').map(Number); return ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(Date.UTC(y, m-1, d)).getUTCDay()]; };
  const dayLabel = s => { const [,m,d] = s.split('-').map(Number); return dow(s)+' '+d+' '+MON[m-1]; };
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
  const tripToday = t => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone:tzOf(t), year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(new Date()).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
  const rangeText = t => { const d = tripDays(t); return d.length ? `${dayLabel(d[0])} – ${dayLabel(d[d.length - 1])} ${d[d.length - 1].slice(0, 4)}` : 'No dates yet'; };

  /* ---------- reservation rules ---------- */
  function opensAt(tz, s, date){
    const r = s.rule || {};
    if(r.type==='rolling' && +r.days > 0) return zoned(addDays(date, -(+r.days)), r.time || '00:00', tz);
    if(r.type==='monthly' && +r.day > 0){
      const [y,m] = date.split('-').map(Number), k = y*12 + (m-1) - (+r.ahead || 1), yy = Math.floor(k/12), mm = k % 12 + 1;
      return zoned(`${yy}-${p2(mm)}-${p2(Math.min(+r.day, daysIn(yy, mm)))}`, r.time || '00:00', tz);
    }
    if(r.type==='fixed' && r.at) return zoned(r.at.slice(0, 10), r.at.slice(11, 16) || '00:00', tz);
    return null;
  }
  const ord = n => n + (['th','st','nd','rd'][(n % 100 - 20) % 10] || ['th','st','nd','rd'][n % 100] || 'th');
  function ruleText(tz, s){
    const r = s.rule || {}, z = abbr(tz);
    if(r.type==='rolling' && +r.days > 0) return `Opens ${r.days} days ahead at ${r.time || '00:00'} ${z}`;
    if(r.type==='monthly' && +r.day > 0) return `Opens on the ${ord(+r.day)} at ${r.time || '00:00'} ${z} for ${(AHEAD.find(a => a[0]===(+r.ahead || 1)) || AHEAD[0])[1]}`;
    if(r.type==='fixed' && r.at) return `Opens ${whenText(zoned(r.at.slice(0,10), r.at.slice(11,16), tz), tz)} ${z}`;
    return '';
  }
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
  function slotsOf(t){
    const out = [], P = plan(t), days = new Set(tripDays(t));
    for(const [date, m] of Object.entries(P)) if(days.has(date)) for(const [k] of MEALS) (m?.[k] || []).forEach((sl, i) => out.push({date, meal:k, sl, i}));
    return out;
  }
  /* a planned meal's booking state: k = walk | booked | open (book now) | soon (opens within 7 days) | wait | none (no rule) | past */
  function state(t, s, sl, date){
    if(!s || s.kind!=='reserve') return {k:'walk', t:'Walk-in'};
    if(sl.booked) return {k:'booked', t:'Booked' + (sl.time ? ' · ' + sl.time : '')};
    if(date < tripToday(t)) return {k:'past', t:'Not booked'};
    const o = opensAt(tzOf(t), s, date);
    if(o==null) return {k:'none', t:'Not booked'};
    const now = Date.now(), d = (o - now) / 864e5;
    if(o <= now) return {k:'open', t:'Book now', o};
    return {k:d <= 7 ? 'soon' : 'wait', t:'Opens ' + whenText(o, tzOf(t)), o, d};
  }
  const relText = d => d < 1 ? 'in ' + plural(Math.max(1, Math.round(d * 24)), 'hour') : 'in ' + plural(Math.ceil(d), 'day');

  /* ---------- saving (with undo); everything is in one item, so each change is one write ---------- */
  function save(it, patch, msg){
    it = fresh(it); const before = {};
    for(const k of Object.keys(patch)) before[k] = clone(it[k] ?? []);
    docPatch('items', it.id, patch); render(true);
    if(msg) toast(msg, () => docPatch('items', it.id, before)); else pushUndo('Meal plan change', () => docPatch('items', it.id, before));
  }
  function editTrip(it, tid, fn, msg){
    const T = clone(tripsOf(fresh(it))), t = T.find(x => x.id===tid); if(!t) return;
    if(fn(t, T)===false) return; save(it, {trips:T}, typeof msg==='function' ? msg(t) : msg);
  }
  const tidy = P => { for(const d of Object.keys(P)){ for(const [k] of MEALS) if(P[d][k] && !P[d][k].length) delete P[d][k]; if(!Object.keys(P[d]).length) delete P[d]; } };
  const editPlan = (it, fn, msg) => { const t = curTrip(fresh(it)); if(!t) return; editTrip(it, t.id, x => { x.plan ||= {}; if(fn(x.plan, x)===false) return false; tidy(x.plan); }, msg); };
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
    const t = curTrip(fresh(it)), f = findSlot(plan(t), id), s = f && shopOf(it, f.c[f.i].sid);
    editPlan(it, P => { const g = findSlot(P, id); if(!g) return false; g.c.splice(g.i, 1); }, s ? `Took ${s.name} off ${dayLabel(f.date)} ${MEAL_NAME[f.meal].toLowerCase()}` : 'Removed');
  }
  /* drag a day: its meals go to the new day and the days between shift by one. The dates stay where they are. */
  function moveDay(it, from, to){
    const t = curTrip(fresh(it)), days = tripDays(t); if(from===to || from < 0 || to < 0 || from >= days.length || to >= days.length) return;
    const P0 = plan(t), lo = Math.min(from, to), hi = Math.max(from, to);
    const booked = days.slice(lo, hi + 1).reduce((a, d) => a + MEALS.reduce((b, [k]) => b + (P0[d]?.[k] || []).filter(x => x.booked).length, 0), 0);
    editPlan(it, P => { const a = days.map(d => P[d]); const [x] = a.splice(from, 1); a.splice(to, 0, x); days.forEach((d, i) => { if(a[i]) P[d] = a[i]; else delete P[d]; }); },
      `Moved Day ${from + 1} to ${dayLabel(days[to])}${booked ? `. Check ${booked===1 ? 'the booked meal' : 'the ' + booked + ' booked meals'} on the days that moved` : ''}`);
  }
  /* keep each trip's restaurants the same when restaurants are added, moved to another city or deleted
     (a restaurant that moves to a city a trip doesn't have brings that city in, with its other restaurants left out) */
  function retrip(T, before, after, add, ren){
    const B = new Set(before.map(s => s.id)), A = new Map(after.map(s => [s.id, s]));
    return T.map(t => { const inc = new Set(tripShopsIn(before, t).map(s => s.id)); if(add && add.trip===t.id) inc.add(add.id);
      const cities = new Set((t.cities || []).map(k => ren && k===ren[0] ? ren[1] : k)); for(const id of inc){ const s = A.get(id); if(s) cities.add(keyOf(s)); }
      const skip = after.filter(s => cities.has(keyOf(s)) && B.has(s.id) && !inc.has(s.id)).map(s => s.id);
      return {...t, cities:[...cities], skip}; });
  }

  /* ---------- icons ---------- */
  const IC_WALK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13" cy="4.5" r="1.8"/><path d="m9 21 2.5-6.5L14 17v4M8 11l3-3.5 3.5 1.5 2.5 3M11.5 14.5 12.5 9"/></svg>';
  const IC_BOOK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M4 10h16M9 15l2 2 4-4"/></svg>';
  const IC_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>';
  const IC_LIST = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v14H4zM4 10h16M10 10v9"/></svg>';
  const IC_BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
  const IC_GRIP = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';
  const kindIcon = s => s.kind==='reserve' ? `<i class="mp-k" title="Reservation">${IC_BOOK}</i>` : `<i class="mp-k" title="Walk-in">${IC_WALK}</i>`;
  const kindWord = s => s.kind==='reserve' ? 'Reservation' : 'Walk-in';
  const cuKey = s => (s.cuisine || '').trim().toLowerCase();

  /* ---------- the page ---------- */
  function view(it, root){
    if(it.v!==3){ root.innerHTML = '<div class="mp"><p class="note">Updating your meal planner…</p></div>'; migrate(); return; }
    if(u(it).view==='master') return masterView(it, root);
    const t = curTrip(it);
    if(!t) return emptyView(it, root);
    tripView(it, t, root);
  }

  function tripSelect(it, t){
    const T = [...tripsOf(it)].sort((a, b) => (a.start || '9').localeCompare(b.start || '9') || (a.name || '').localeCompare(b.name || ''));
    return `<select class="txt-in mp-tsel" data-mp-trip aria-label="Trip">${T.map(x => `<option value="${esc(x.id)}"${x.id===t.id ? ' selected' : ''}>${esc(x.name || 'Untitled trip')}</option>`).join('')}<option value="${NEW}">New trip…</option></select>`;
  }

  function tripView(it, t, root){
    const days = tripDays(t), P = plan(t), all = slotsOf(t), tz = tzOf(t), ms = shown(t), mk = ms.map(x => x[0]);
    const res = all.map(x => ({...x, s:shopOf(it, x.sl.sid)})).filter(x => x.s?.kind==='reserve');
    const st = res.map(x => state(t, x.s, x.sl, x.date));
    const booked = st.filter(x => x.k==='booked').length, open = st.filter(x => x.k==='open' || x.k==='none').length, soon = st.filter(x => x.k==='soon').length;
    const td = tripToday(t), n = days.length, lost = missingCount(it, t), here = tripShops(it, t);
    const hid = Object.fromEntries(MEALS.map(([k]) => [k, all.filter(x => x.meal===k).length]));
    const chips = (date, meal) => (P[date]?.[meal] || []).map(sl => { const s = shopOf(it, sl.sid);
      if(!s) return `<div class="mp-chip ms-missing" data-slot="${esc(sl.id)}" tabindex="0" role="button" aria-label="Missing restaurant, ${esc(MEAL_NAME[meal])} ${esc(dayLabel(date))}"><span class="mp-cn"><span class="mp-ct">Missing restaurant</span></span><span class="mp-cs">Not in the master list</span></div>`;
      const x = state(t, s, sl, date), cu = (s.cuisine || '').trim();
      return `<div class="mp-chip ms-${x.k}" data-slot="${esc(sl.id)}" tabindex="0" role="button" aria-label="${esc(s.name)}${cu ? ', ' + esc(cu) : ''}, ${esc(MEAL_NAME[meal])} ${esc(dayLabel(date))}: ${esc(x.t)}">
        <span class="mp-cn"><span class="mp-ct">${cu ? `<span class="mp-cu">${esc(cu)}</span><span class="mp-sep" aria-hidden="true"> · </span>` : ''}${esc(s.name)}</span></span><span class="mp-cs">${kindIcon(s)}<span class="mp-cst">${esc(x.k==='soon' || x.k==='wait' ? 'Opens ' + relText(x.d) + ' · ' + whenText(x.o, tzOf(t)) : x.t)}</span></span></div>`; }).join('');
    const mealBtn = ([k, l]) => { const on = mk.includes(k), c = hid[k];
      return `<button data-mp-meal="${k}" aria-pressed="${on}" title="${on ? 'Showing ' + l.toLowerCase() : l + ' is hidden' + (c ? '. Its ' + plural(c, 'planned meal') + (c===1 ? ' is' : ' are') + ' kept and still counted.' : '')}">${l}${!on && c ? `<i class="mp-hc" aria-label="${plural(c, 'planned meal')} hidden">${c}</i>` : ''}</button>`; };
    const country = (TZS.find(z => z[0]===tz) || [tz, tz])[1];
    root.innerHTML = `<div class="mp" data-mp="${esc(it.id)}" style="--mc:${ms.length}">
      <div class="mp-bar">
        ${tripSelect(it, t)}
        <button class="mp-trip" data-mp-act="trip" title="Change the trip's name, dates or destination"><span class="mp-tt"><b>${esc(rangeText(t))}</b><span>${n ? plural(n, 'day') + ' · ' : ''}${esc(country)} · now ${esc(at(Date.now(), tz, {weekday:'short', hour:'2-digit', minute:'2-digit', hourCycle:'h23'}))} ${esc(abbr(tz))}</span></span><i class="mp-ed">${IC_EDIT}</i></button>
        <div class="mp-meals" role="group" aria-label="Meals to show">${MEALS.map(mealBtn).join('')}</div>
        <div class="mp-sum" role="status">${res.length ? `<span><b>${booked}</b> of ${res.length} booked</span>` : '<span>No reservations planned</span>'}${open ? `<span class="is-over"><b>${open}</b> to book now</span>` : ''}${soon ? `<span class="is-soon"><b>${soon}</b> opening this week</span>` : ''}</div>
        <span class="spacer"></span>
        <button class="chip-btn mp-ml" data-mp-act="master" title="All your restaurants, by country and city">${IC_LIST}Master list <b>${shopsOf(it).length}</b></button>
        <button class="chip-btn mp-ph" data-mp-act="list" aria-expanded="${!!u(it).open}">Restaurants <b>${here.length}</b></button>
      </div>
      ${lost ? `<p class="mp-warn" role="status"><span>${plural(lost, 'planned meal')} point${lost===1 ? 's' : ''} at ${lost===1 ? 'a restaurant' : 'restaurants'} that ${lost===1 ? 'isn\'t' : 'aren\'t'} in the master list any more, so ${lost===1 ? 'it shows' : 'they show'} as missing.</span><span class="mp-wa"><button class="btn sm" data-mp-act="dropmissing">Take missing meals off</button></span></p>` : ''}
      <div class="mp-main">
        ${n ? `<div class="mp-grid" role="table" aria-label="Meals by day">
          <div class="mp-row mp-head" role="row"><span role="columnheader">Day</span>${ms.map(([, l]) => `<span role="columnheader">${l}</span>`).join('')}</div>
          ${days.map((d, i) => `<div class="mp-row${d===td ? ' is-today' : ''}${d < td ? ' is-past' : ''}" role="row" data-date="${d}">
            <div class="mp-day" role="rowheader"><button class="mp-dh" data-dh="${i}" aria-label="Move Day ${i + 1} (${esc(dayLabel(d))}). Drag, or use the up and down arrow keys" title="Drag to move this day's meals">${IC_GRIP}</button><span class="mp-dt"><b>Day ${i + 1}</b><span>${esc(dayLabel(d))}${d===td ? ' · today' : ''}</span></span></div>
            ${ms.map(([k, l]) => `<div class="mp-cell" role="cell" data-meal-label="${l}"><div class="mp-slots" data-date="${d}" data-meal="${k}">${chips(d, k)}</div><button class="mp-add" data-add="${d}|${k}" aria-label="Add ${l.toLowerCase()} on ${esc(dayLabel(d))}" title="Add ${l.toLowerCase()}">${ICON.plus}</button></div>`).join('')}
          </div>`).join('')}
        </div>` : `<section class="panel mp-nodates"><h2>Set the trip dates</h2><p class="note">Pick the first and last day of ${esc(t.name || 'this trip')} to start planning meals.</p><div class="row-start"><button class="pill" data-mp-act="trip">Set dates</button></div></section>`}
        ${listHTML(it, t)}
      </div></div>`;
    bind(it, root);
  }

  function emptyView(it, root){
    const n = shopsOf(it).length;
    root.innerHTML = `<div class="mp" data-mp="${esc(it.id)}"><section class="panel mp-setup">
      <h2>Plan your first trip</h2>
      <p class="note">Add a trip with its dates and destination, then choose the cities you're visiting from your master list. ${n ? `Your master list has ${plural(n, 'restaurant')}.` : 'Your master list holds every restaurant you like, by country and city.'}</p>
      <div class="row-start"><button class="pill" data-mp-act="newtrip">${ICON.plus}New trip</button><button class="btn" data-mp-act="master">${IC_LIST}Master list</button></div>
    </section></div>`;
  }

  function listHTML(it, t){
    const U = u(it), q = U.q.trim().toLowerCase(), uses = {}, list0 = tripShops(it, t), cities = t.cities || [];
    const left = shopsOf(it).filter(s => cities.includes(keyOf(s)) && (t.skip || []).includes(s.id)).length;
    slotsOf(t).forEach(x => (uses[x.sl.sid] ||= []).push(x));
    const match = s => (!q || [s.name, s.area, s.city, s.cuisine, s.notes].join(' ').toLowerCase().includes(q)) &&
      (U.f==='all' || (U.f==='free' && !uses[s.id]) || (U.f==='reserve' && s.kind==='reserve') || (U.f==='walkin' && s.kind!=='reserve'));
    const list = list0.filter(match), sort = a => a.sort((x, y) => (!!uses[x.id] - !!uses[y.id]) || (x.name || '').localeCompare(y.name || ''));
    const seg = (v, l) => `<button data-mp-f="${v}" aria-pressed="${U.f===v}">${l}</button>`;
    const row = s => { const us = uses[s.id] || [];
      return `<div class="mp-shop${us.length ? ' is-used' : ''}" data-shop="${esc(s.id)}">
        <button class="mp-sn" data-edit-shop="${esc(s.id)}" title="Edit ${esc(s.name)}">${kindIcon(s)}<span class="mp-st"><b>${esc(s.name || 'Untitled')}</b><span>${esc([s.area, s.cuisine].filter(Boolean).join(' · ') || kindWord(s))}</span></span></button>
        ${us.length ? `<span class="mp-used" title="${esc(us.map(x => dayLabel(x.date) + ' ' + MEAL_NAME[x.meal].toLowerCase()).join(', '))}">${esc(us.length > 1 ? plural(us.length, 'meal') : dayLabel(us[0].date).replace(/^\w+ /, '') + ' ' + MEAL_NAME[us[0].meal].toLowerCase())}</span>`
          : s.kind==='reserve' && ruleText(tzOf(t), s) ? `<span class="mp-rule" title="${esc(ruleText(tzOf(t), s))}">${esc(ruleText(tzOf(t), s).replace(/^Opens /, ''))}</span>` : ''}
      </div>`; };
    const groups = byCountry(it, list), many = groups.reduce((a, g) => a + g.cities.length, 0) > 1;
    const body = many ? groups.flatMap(g => g.cities).map(c => `<h3 class="mp-ch">${esc(cityName(it, c.key))}</h3>${sort(c.shops).map(row).join('')}`).join('') : sort(list).map(row).join('');
    const where = cities.length ? cities.map(k => cityName(it, k)).join(', ') : '';
    const empty = !cities.length ? 'Choose the cities you\'re visiting. Their restaurants from your master list show here.'
      : !list0.length ? (left ? 'Every restaurant in these cities is left out of this trip.' : 'No restaurants in these cities yet. Add some here or in the master list.') : 'No restaurants match.';
    return `<aside class="mp-list${U.open ? ' open' : ''}" aria-label="Restaurants">
      <div class="mp-lh"><h2>Restaurants <span>${list0.length}</span></h2><button class="btn sm" data-mp-act="editlist">${IC_EDIT}Edit list</button><button class="pill sm" data-mp-act="addshop" aria-label="Add a restaurant">${ICON.plus}Add</button></div>
      ${where ? `<p class="mp-src" title="${esc(where)}"><span>${esc(where)}</span>${left ? `<span class="mp-lo">· ${left} left out</span>` : ''}</p>` : ''}
      ${list0.length ? `<input class="txt-in mp-q" type="search" placeholder="Search restaurants" value="${esc(U.q)}" data-mp-q aria-label="Search restaurants" autocomplete="off">
      <div class="mp-fr"><div class="seg mp-f" role="group" aria-label="Show">${seg('all','All')}${seg('free','Not planned')}${seg('reserve','Booking')}${seg('walkin','Walk-in')}</div></div>` : ''}
      <div class="mp-shops" data-shops>${list.length ? body : `<p class="mp-none">${empty}${!cities.length ? '<br><button class="btn sm" data-mp-act="editlist">Choose cities</button>' : ''}</p>`}</div>
      ${!list0.length ? '' : `<p class="mp-hint">${TOUCH ? 'Tap + in a meal to add a restaurant. Drag a day by its handle to move it.' : 'Drag a restaurant into a meal. Drag it back here to take it out.'}</p>`}
    </aside>`;
  }

  /* the master list: every restaurant, by country, then city */
  function masterView(it, root){
    const t = curTrip(it), A = shopsOf(it), inTrips = {};
    tripsOf(it).forEach(x => tripShops(it, x).forEach(s => (inTrips[s.id] ||= []).push(x.name || 'Untitled trip')));
    const nCities = new Set(A.map(keyOf)).size;
    root.innerHTML = `<div class="mp mp-mv" data-mp="${esc(it.id)}">
      <div class="mp-bar">
        <button class="chip-btn mp-back" data-mp-act="back">${IC_BACK}${t ? esc(t.name || 'Back to trip') : 'Trips'}</button>
        <div class="mp-trip is-static"><span class="mp-tt"><b>Master list</b><span>${plural(A.length, 'restaurant')}${nCities ? ' · ' + plural(nCities, 'city').replace('citys', 'cities') : ''}</span></span></div>
        <span class="spacer"></span>
        <button class="pill" data-mp-act="addshop">${ICON.plus}Add restaurant</button>
      </div>
      ${A.length ? `<div class="mp-mtools"><input class="txt-in mp-q" type="search" placeholder="Search the master list" value="${esc(u(it).mq)}" data-mp-mq aria-label="Search the master list" autocomplete="off">
        <div class="seg mp-f" role="group" aria-label="Show">${[['all','All'],['reserve','Booking'],['walkin','Walk-in']].map(([v, l]) => `<button data-mp-mf="${v}" aria-pressed="${u(it).mf===v}">${l}</button>`).join('')}</div></div>` : ''}
      <div class="mp-mb" data-mv-body>${masterBody(it, inTrips)}</div>
    </div>`;
    bind(it, root);
  }
  function masterBody(it, inTrips){
    if(!inTrips){ inTrips = {}; tripsOf(it).forEach(x => tripShops(it, x).forEach(s => (inTrips[s.id] ||= []).push(x.name || 'Untitled trip'))); }
    const U = u(it), q = U.mq.trim().toLowerCase(), A = shopsOf(it);
    if(!A.length) return `<section class="panel mp-setup"><h2>Your master list is empty</h2><p class="note">Add the restaurants you like, with their country and city. Each trip then picks the cities it visits, and you can leave out any restaurant you don't want on that trip.</p><div class="row-start"><button class="pill" data-mp-act="addshop">${ICON.plus}Add restaurant</button></div></section>`;
    const match = s => (!q || [s.name, s.area, s.city, s.country, s.cuisine, s.notes].join(' ').toLowerCase().includes(q)) && (U.mf==='all' || (U.mf==='reserve' && s.kind==='reserve') || (U.mf==='walkin' && s.kind!=='reserve'));
    const groups = byCountry(it, A.filter(match));
    if(!groups.length) return '<p class="mp-none">No restaurants match.</p>';
    const row = s => { const tr = inTrips[s.id] || [], rt = s.kind==='reserve' ? ruleText(shopTz(s), s) : '';
      return `<button class="mp-shop mp-mrow" data-edit-shop="${esc(s.id)}" title="Edit ${esc(s.name)}">${kindIcon(s)}<span class="mp-st"><b>${esc(s.name || 'Untitled')}</b><span>${esc([s.area, s.cuisine].filter(Boolean).join(' · ') || kindWord(s))}</span></span>${tr.length ? `<span class="mp-used" title="${esc('In ' + tr.join(', '))}">${tr.length > 1 ? 'In ' + tr.length + ' trips' : 'In ' + esc(tr[0])}</span>` : rt ? `<span class="mp-rule" title="${esc(rt)}">${esc(rt.replace(/^Opens /, ''))}</span>` : ''}</button>`; };
    return groups.map(g => `<section class="mp-cty" aria-label="${esc(g.country || 'No country')}"><h2>${esc(g.country || 'No country yet')} <span>${g.cities.reduce((a, c) => a + c.shops.length, 0)}</span></h2>
      <div class="mp-cities">${g.cities.map(c => `<div class="mp-city" data-city="${esc(c.key)}"><div class="mp-cth"><h3>${esc(c.city || 'No city yet')} <span>${c.shops.length}</span></h3>
        <button class="btn sm" data-mp-act="renamecity" data-key="${esc(c.key)}">${c.city ? 'Rename' : 'Set city'}</button><button class="btn sm mp-ia" data-mp-act="addshop" data-key="${esc(c.key)}" aria-label="Add a restaurant in ${esc(c.city || g.country || 'this group')}" title="Add a restaurant here">${ICON.plus}</button></div>
        ${[...c.shops].sort((a, b) => cuKey(a).localeCompare(cuKey(b)) || (a.name || '').localeCompare(b.name || '')).map(row).join('')}</div>`).join('')}</div></section>`).join('');
  }

  /* ---------- drag and drop ---------- */
  let sortables = [];
  function bind(it, root){
    sortables.forEach(s => { try{ s.destroy(); }catch(e){} }); sortables = [];
    if(!window.Sortable || u(it).view==='master') return;
    const common = {animation:RM ? 0 : 150, delay:200, delayOnTouchOnly:true, touchStartThreshold:6, forceFallback:true, fallbackOnBody:true, fallbackClass:'dragging', fallbackTolerance:3,
      scroll:true, bubbleScroll:true, scrollSensitivity:TOUCH ? 56 : 44, scrollSpeed:9,
      onStart(){ S.dragging = true; document.body.classList.add('is-dragging', 'mp-dragging'); },
      onEnd(){ S.dragging = false; document.body.classList.remove('is-dragging', 'mp-dragging'); setTimeout(() => render(true), 0); setTimeout(() => document.dispatchEvent(new MouseEvent('click', {bubbles:true})), 0); }};
    const list = $('[data-shops]', root);
    if(list) sortables.push(Sortable.create(list, {...common, group:{name:'meal', pull:'clone', put:true}, sort:false, draggable:'.mp-shop', filter:'.mp-none,.mp-ch', ghostClass:'mp-ghost',
      onAdd(e){ const id = e.item.dataset.slot; e.item.remove(); if(id) removeSlot(it, id); }}));
    $$('.mp-slots', root).forEach(el => sortables.push(Sortable.create(el, {...common, group:{name:'meal', pull:true, put:true}, draggable:'.mp-chip', ghostClass:'mp-ghost', emptyInsertThreshold:14,
      onAdd(e){ const date = el.dataset.date, meal = el.dataset.meal, sid = e.item.dataset.shop, id = e.item.dataset.slot, i = e.newDraggableIndex ?? e.newIndex;
        e.item.remove(); if(sid) addSlot(it, sid, date, meal, i); else if(id) moveSlot(it, id, date, meal, i); },
      onUpdate(e){ const id = e.item.dataset.slot; if(id) moveSlot(it, id, el.dataset.date, el.dataset.meal, e.newDraggableIndex ?? e.newIndex); }})));
    const grid = $('.mp-grid', root);
    if(grid) sortables.push(Sortable.create(grid, {...common, delay:0, group:{name:'mpdays', pull:false, put:false}, handle:'.mp-dh', draggable:'.mp-row[data-date]', ghostClass:'mp-dghost', direction:'vertical',
      onEnd(e){ common.onEnd(); const a = e.oldDraggableIndex, b = e.newDraggableIndex; if(a!=null && b!=null && a!==b) moveDay(it, a, b); }}));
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
  const tzSelect = (id, v) => `<label class="field"><span class="lbl">Destination</span><select class="txt-in" id="${id}">${TZS.map(([z, l]) => `<option value="${z}"${z===v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;

  /* a restaurant in the master list. ctx.trip: opened from a trip (a new one joins that trip); ctx.key: a city to put a new one in */
  function shopModal(it, s, op, ctx = {}){
    const isNew = !s, t = ctx.trip ? tripsOf(fresh(it)).find(x => x.id===ctx.trip) : null;
    let ck = ctx.key || (t && (t.cities || []).length===1 ? t.cities[0] : '');
    const pre = ck ? cityLabel(it, ck) : {country:t ? tripCountry(t) : '', city:''};
    s = s ? clone(s) : {id:uid(), name:'', country:pre.country, city:pre.city, area:'', cuisine:'', kind:'walkin', link:'', maps:'', notes:'', rule:{type:'none'}};
    let kind = s.kind || 'walkin', rule = {type:'none', ...(s.rule || {})};
    const tz = () => t ? tzOf(t) : COUNTRY_TZ[norm($('#msCty')?.value ?? s.country)] || 'Asia/Tokyo';
    const countries = [...new Set([...shopsOf(it).map(x => (x.country || '').trim()), ...Object.values(TZ_COUNTRY)].filter(Boolean))].sort();
    const cities = [...new Set([...shopsOf(it).map(x => (x.city || '').trim()), ...CITIES].filter(Boolean))].sort();
    const fromTrip = !isNew && t && tripShops(it, t).some(x => x.id===s.id);
    const uses = tripsOf(fresh(it)).filter(x => tripShops(it, x).some(y => y.id===s.id)).length;
    const ruleBody = () => `
      <div class="field"><span class="lbl" id="mrL">Booking opens</span><div class="seg full" role="group" aria-labelledby="mrL">${[['none','Unknown'],['rolling','Days ahead'],['monthly','Monthly release'],['fixed','Set date']].map(([v, l]) => `<button data-rt="${v}" aria-pressed="${rule.type===v}">${l}</button>`).join('')}</div></div>
      ${rule.type==='rolling' ? `<div class="mp-two">${inp('mrDays', 'Days in advance', 'number', rule.days || 30, 'min="1" max="400" inputmode="numeric"')}${inp('mrTime', 'At (local time)', 'time', rule.time || '00:00')}</div>` : ''}
      ${rule.type==='monthly' ? `<div class="mp-three">${inp('mrDay', 'Day of the month', 'number', rule.day || 1, 'min="1" max="31" inputmode="numeric"')}${inp('mrTime', 'At (local time)', 'time', rule.time || '10:00')}<label class="field"><span class="lbl">Opens for</span><select class="txt-in" id="mrAhead">${AHEAD.map(([n, l]) => `<option value="${n}"${(+rule.ahead || 1)===n ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>` : ''}
      ${rule.type==='fixed' ? inp('mrAt', 'Opens on (local time)', 'datetime-local', rule.at || '') : ''}
      <p class="note mp-rnote" id="mrNote">${esc(ruleExample())}</p>`;
    const ruleExample = () => rule.type==='rolling' ? 'Like “Reservations open 60 days in advance.”' : rule.type==='monthly' ? 'Like “Reservations for the following month open on the 1st at 10:00 JST.”' : rule.type==='fixed' ? 'For one-off releases, such as a holiday menu.' : 'Paste the restaurant\'s rule below and press Read rule, or choose how it works.';
    const body = () => `
      ${!isNew && uses > 1 ? `<p class="mp-onote">In ${plural(uses, 'trip')}. Changes here show in each of them.</p>` : ''}
      ${inp('msName', 'Name', 'text', s.name, 'placeholder="e.g. Sushi Saito" maxlength="80"')}
      <div class="mp-two">${inp('msCty', 'Country', 'text', s.country, 'placeholder="e.g. Japan" list="mpCtyL" autocomplete="off"')}${inp('msCity', 'City', 'text', s.city, 'placeholder="e.g. Tokyo" list="mpCityL" autocomplete="off"')}</div>
      <datalist id="mpCtyL">${countries.map(c => `<option value="${esc(c)}">`).join('')}</datalist><datalist id="mpCityL">${cities.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
      <div class="mp-two">${inp('msArea', 'Area', 'text', s.area, 'placeholder="e.g. Ginza"')}${inp('msCui', 'Food', 'text', s.cuisine, 'placeholder="e.g. Sushi"')}</div>
      <div class="field"><span class="lbl" id="mkL">How to get in</span><div class="seg full" role="group" aria-labelledby="mkL"><button data-kind="walkin" aria-pressed="${kind!=='reserve'}">${IC_WALK}Walk-in</button><button data-kind="reserve" aria-pressed="${kind==='reserve'}">${IC_BOOK}Reservation</button></div></div>
      ${kind==='reserve' ? `${inp('msLink', 'Reservation link', 'url', s.link, 'placeholder="https://www.tablecheck.com/…" inputmode="url"')}
        <label class="field"><span class="lbl">Reservation rule (their wording)</span><textarea class="txt-in" id="msRuleTxt" rows="2" placeholder="e.g. Reservations for the following month open on the 1st of each month at 10:00 (JST)">${esc(rule.text || '')}</textarea></label>
        <div class="row-start"><button class="btn sm" data-x="parse">Read rule</button></div>
        <div id="mrBox">${ruleBody()}</div>` : ''}
      ${inp('msMaps', 'Map link', 'url', s.maps, 'placeholder="Google Maps link" inputmode="url"')}
      <label class="field"><span class="lbl">Notes</span><textarea class="txt-in" id="msNotes" rows="2">${esc(s.notes || '')}</textarea></label>
      ${fromTrip ? `<div class="mp-remove"><span class="lbl">Not wanted?</span><div class="mp-links"><button class="btn" data-x="leave">Leave out of ${esc(t.name || 'this trip')}</button><button class="btn danger" data-x="del">Delete from master list…</button></div><p class="note">Leaving it out only affects this trip. Deleting removes it from the master list and every trip.</p></div>` : ''}`;
    const keep = () => { if($('#msName')){ s.name = val('msName'); s.country = val('msCty'); s.city = val('msCity'); s.area = val('msArea'); s.cuisine = val('msCui'); s.maps = val('msMaps'); s.notes = $('#msNotes').value.trim(); }
      if($('#msLink')) s.link = val('msLink'); if($('#msRuleTxt')) rule.text = $('#msRuleTxt').value.trim(); readRule(); };
    const readRule = () => { if($('#mrDays')) rule.days = +val('mrDays') || ''; if($('#mrDay')) rule.day = +val('mrDay') || ''; if($('#mrTime')) rule.time = val('mrTime') || '00:00'; if($('#mrAhead')) rule.ahead = +val('mrAhead') || 1; if($('#mrAt')) rule.at = val('mrAt'); };
    const redraw = () => { keep(); m.querySelector('.mp-sbody').innerHTML = body(); };
    const m = formModal({title:isNew ? 'Add restaurant' : 'Edit restaurant', op, action:isNew ? 'Add' : 'Save',
      body:`<div class="mp-sbody">${body()}</div>`,
      extra:isNew || fromTrip ? '' : `<button class="btn danger grow" data-x="del">Delete</button>`,
      onClick(e){
        const k = e.target.closest('[data-kind]'); if(k){ kind = k.dataset.kind; redraw(); return true; }
        const r = e.target.closest('[data-rt]'); if(r){ keep(); rule.type = r.dataset.rt; $('#mrBox').innerHTML = ruleBody(); return true; }
        const x = e.target.closest('[data-x]');
        if(x?.dataset.x==='parse'){ keep(); const p = parseRule(rule.text); if(p){ Object.assign(rule, p); $('#mrBox').innerHTML = ruleBody(); $('#mrNote').textContent = 'Read from the text: ' + ruleText(tz(), {rule}) + '. Check it looks right.'; } else { $('#mrNote').textContent = 'Couldn\'t read a rule from that text. Choose how it works above.'; } return true; }
        if(x?.dataset.x==='leave'){ closeModal(); leaveOut(it, t, s); return true; }
        if(x?.dataset.x==='del'){ closeModal(); deleteShop(it, s, op); return true; }
        return false;
      },
      onSave(){ keep(); if(!s.name){ $('#msName').focus(); return false; }
        s.kind = kind; s.rule = kind==='reserve' ? rule : {type:'none'};
        const f = fresh(it), before = shopsOf(f), after = clone(before), i = after.findIndex(y => y.id===s.id); if(i < 0) after.push(s); else after[i] = s;
        const T = retrip(tripsOf(f), before, after, isNew && t ? {trip:t.id, id:s.id} : null);
        save(it, {shops:after, trips:T}, isNew ? `Added ${s.name}${t ? ' to ' + (t.name || 'this trip') : ' to the master list'}` : `Saved ${s.name}`); }});
    requestAnimationFrame(() => { if(isNew) $('#msName')?.focus(); });
  }

  function slotModal(it, t, id, op){
    const f = findSlot(plan(t), id); if(!f) return; const sl = clone(f.c[f.i]); const s = shopOf(it, sl.sid);
    if(!s) return formModal({title:'Missing restaurant', op, action:'Close',
      body:`<p class="note">${esc(dayLabel(f.date))} · ${esc(MEAL_NAME[f.meal])}. This meal points at a restaurant that isn't in the master list any more.</p>`,
      extra:`<button class="btn danger grow" data-x="rm">Take off this meal</button>`,
      onClick(e){ if(e.target.closest('[data-x="rm"]')){ closeModal(); removeSlot(it, id); return true; } return false; }, onSave(){} });
    const tz = tzOf(t), x = state(t, s, sl, f.date), o = s.kind==='reserve' ? opensAt(tz, s, f.date) : null;
    const opens = o ? `<p class="mp-open ms-${x.k}"><b>${o <= Date.now() ? 'Booking is open' : 'Booking opens ' + esc(whenText(o, tz)) + ' ' + esc(abbr(tz))}</b>${o > Date.now() ? `<span>${esc(relText((o - Date.now()) / 864e5))} · ${esc(whenText(o, localTz))} your time</span>` : ''}${s.rule?.text ? `<span class="mp-rt">“${esc(s.rule.text)}”</span>` : ''}</p>`
      : s.kind==='reserve' ? `<p class="mp-open ms-none"><b>No reservation rule yet</b><span>Add one to the restaurant to see when booking opens.</span></p>` : '';
    formModal({title:s.name, op, action:'Save',
      body:`<p class="note">${esc(dayLabel(f.date))} · ${esc(MEAL_NAME[f.meal])} · ${esc([s.city, s.area, s.cuisine].filter(Boolean).join(' · ') || kindWord(s))}</p>
        ${opens}
        ${s.kind==='reserve' ? `<label class="mp-check"><input type="checkbox" id="mlBooked" ${sl.booked ? 'checked' : ''}><span>Booked</span></label>
          <div class="mp-two">${inp('mlTime', `Reservation time (${esc(abbr(tz))})`, 'time', sl.time)}${inp('mlRef', 'Confirmation number', 'text', sl.ref)}</div>` : ''}
        <label class="field"><span class="lbl">Notes</span><textarea class="txt-in" id="mlNote" rows="2" placeholder="e.g. Omakase course, card required">${esc(sl.note || '')}</textarea></label>
        <div class="mp-links">${s.link ? `<a class="btn" href="${esc(s.link)}" target="_blank" rel="noopener">Open reservation page</a>` : ''}${s.maps ? `<a class="btn" href="${esc(s.maps)}" target="_blank" rel="noopener">Map</a>` : ''}<button class="btn" data-x="shop">Edit restaurant</button></div>`,
      extra:`<button class="btn danger grow" data-x="rm">Take off this meal</button>`,
      onClick(e){ const b = e.target.closest('[data-x]'); if(!b) return false;
        if(b.dataset.x==='rm'){ closeModal(); removeSlot(it, id); return true; }
        if(b.dataset.x==='shop'){ closeModal(); shopModal(it, s, op, {trip:t.id}); return true; } return false; },
      onSave(){ const booked = !!$('#mlBooked')?.checked, time = val('mlTime'), ref = val('mlRef'), note = $('#mlNote').value.trim();
        editPlan(it, P => { const g = findSlot(P, id); if(!g) return false; Object.assign(g.c[g.i], {booked, time, ref, note}); }, booked && !sl.booked ? `Booked ${s.name}` : `Saved ${s.name}`); }});
  }

  /* a trip's name, dates and destination (t = null for a new trip) */
  function tripModal(it, t, op){
    const isNew = !t, base = curTrip(it);
    formModal({title:isNew ? 'New trip' : 'Trip', op, action:isNew ? 'Create trip' : 'Save',
      body:`${inp('mpName', 'Trip name', 'text', t?.name || '', 'placeholder="e.g. Japan 2027" maxlength="60"')}
        <div class="mp-three">${inp('mpStart', 'First day', 'date', t?.start || '')}${inp('mpEnd', 'Last day', 'date', t?.end || '')}${tzSelect('mpTz', t ? tzOf(t) : tzOf(base))}</div>
        <p class="note">${isNew ? 'Next you choose the cities you\'re visiting from your master list.' : 'Meals planned on days outside new dates are kept, and come back if you move the dates back.'}</p>`,
      extra:isNew ? '' : `<button class="btn danger grow" data-x="deltrip">Delete trip…</button>`,
      onClick(e){ if(e.target.closest('[data-x="deltrip"]')){ closeModal(); deleteTrip(it, t, op); return true; } return false; },
      onSave(){
        const name = val('mpName'), a = val('mpStart'), b = val('mpEnd');
        if(!name){ $('#mpName').focus(); return false; }
        if(!a){ $('#mpStart').focus(); return false; }
        if(!b || b < a){ $('#mpEnd').focus(); toast('The last day must be on or after the first day'); return false; }
        if(dayDiff(b) - dayDiff(a) > 89){ toast('Trips can be up to 90 days'); return false; }
        const tz = $('#mpTz').value;
        if(!isNew) return editTrip(it, t.id, x => { Object.assign(x, {name, start:a, end:b, tz}); }, 'Trip saved');
        const nt = {id:uid(), name, start:a, end:b, tz, meals:['b','l','d'], cities:[], skip:[], plan:{}};
        pickTrip(it, nt.id);
        save(it, {trips:[...tripsOf(fresh(it)), nt]}, `Created ${name}`);
        if(shopsOf(fresh(it)).length) setTimeout(() => listModal(it, nt.id, op), 0);
      }});
    requestAnimationFrame(() => { if(isNew) $('#mpName')?.focus(); });
  }
  const byCityCount = (it, k) => shopsOf(it).filter(s => keyOf(s)===k).length;

  async function deleteTrip(it, t, op){
    const n = Object.values(plan(t)).reduce((a, d) => a + MEALS.reduce((b, [k]) => b + (d?.[k] || []).length, 0), 0);
    const ok = await confirmModal({title:`Delete “${t.name || 'this trip'}”?`, body:`This deletes the trip${n ? ' and its ' + plural(n, 'planned meal') : ''}. Its restaurants stay in the master list. You can undo for a few seconds.`, action:'Delete trip', opener:op});
    if(!ok) return;
    save(it, {trips:tripsOf(fresh(it)).filter(x => x.id!==t.id)}, `Deleted ${t.name || 'trip'}`);
  }

  /* "Edit list": choose the trip's cities from the master list, and tick the restaurants it uses */
  function listModal(it, tid, op, state0){
    const f0 = fresh(it), t = tripsOf(f0).find(x => x.id===tid); if(!t) return;
    const A = shopsOf(f0);
    if(!A.length) return formModal({title:`Restaurants for ${t.name || 'this trip'}`, op, action:'Open master list',
      body:'<p class="note">Your master list is empty. Add restaurants there, with their country and city, then choose the cities for this trip.</p>', onSave(){ u(it).view = 'master'; render(true); }});
    const cities = new Set(state0?.cities || t.cities || []), skip = new Set(state0?.skip || t.skip || []); let q = state0?.q || '';
    const before = new Set(tripShops(f0, t).map(s => s.id));
    const all = byCountry(f0, A, [...cities].filter(k => !A.some(s => keyOf(s)===k)));
    const hit = s => !q || [s.name, s.area, s.city, s.cuisine].join(' ').toLowerCase().includes(q);
    const list = () => all.map(g => { const cs = g.cities.filter(c => !q || c.shops.some(hit) || (c.city || '').toLowerCase().includes(q)); if(!cs.length) return '';
      return `<div class="mp-grp" role="group" aria-label="${esc(g.country || 'No country')}"><h3>${esc(g.country || 'No country yet')}</h3>${cs.map(c => { const on = cities.has(c.key), inN = c.shops.filter(s => !skip.has(s.id)).length;
        return `<div class="mp-cbox${on ? ' is-on' : ''}"><label class="mp-ck mp-cck"><input type="checkbox" data-city="${esc(c.key)}"${on ? ' checked' : ''}><span class="mp-st"><b>${esc(c.city || 'No city yet')}</b><span>${on ? `${inN} of ${c.shops.length} restaurants` : plural(c.shops.length, 'restaurant')}</span></span></label>
          ${on ? `<div class="mp-cshops">${[...c.shops].filter(s => hit(s) || (c.city || '').toLowerCase().includes(q)).sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(s => { const n = planCount(t, s.id);
            return `<label class="mp-ck"><input type="checkbox" data-ck="${esc(s.id)}"${skip.has(s.id) ? '' : ' checked'}><span class="mp-st"><b>${esc(s.name)}</b><span>${esc([s.area, s.cuisine, kindWord(s)].filter(Boolean).join(' · '))}</span></span>${n ? `<em class="mp-pl">Planned ${n===1 ? 'once' : n + ' times'}</em>` : ''}</label>`; }).join('')}</div>` : ''}</div>`; }).join('')}</div>`; }).join('') || '<p class="mp-none">Nothing matches.</p>';
    const inTrip = () => A.filter(s => cities.has(keyOf(s)) && !skip.has(s.id));
    const count = () => `${plural(inTrip().length, 'restaurant')} in ${plural(cities.size, 'city').replace('citys', 'cities')}`;
    const sync = () => { $('#mpChL').innerHTML = list(); $('#mpChN').textContent = count(); };
    const mm = formModal({title:`Restaurants for ${t.name || 'this trip'}`, op, action:'Save',
      body:`<p class="note">Tick the cities you're visiting, then untick any restaurant you don't want on this trip. They stay in the master list.</p>
        <input class="txt-in mp-q" type="search" id="mpChQ" placeholder="Search cities and restaurants" autocomplete="off" aria-label="Search cities and restaurants" value="${esc(q)}">
        <div class="mp-chbar"><span id="mpChN" role="status">${count()}</span><span class="spacer"></span><button class="btn sm" data-x="all">Select all</button><button class="btn sm" data-x="none">Select none</button></div>
        <div class="mp-choose" id="mpChL">${list()}</div>`,
      extra:`<button class="btn grow mp-tomaster" data-x="master">${IC_LIST}Master list</button>`,
      onClick(e){ const x = e.target.closest('[data-x]');
        const vis = () => A.filter(s => cities.has(keyOf(s)) && hit(s));
        if(x?.dataset.x==='all'){ vis().forEach(s => skip.delete(s.id)); sync(); return true; }
        if(x?.dataset.x==='none'){ vis().forEach(s => skip.add(s.id)); sync(); return true; }
        if(x?.dataset.x==='master'){ closeModal(); u(it).view = 'master'; render(true); return true; }
        const cc = e.target.closest('[data-city]'); if(cc && cc.tagName==='INPUT'){ setTimeout(() => { if(cc.checked) cities.add(cc.dataset.city); else cities.delete(cc.dataset.city); sync(); $(`[data-city="${CSS.escape(cc.dataset.city)}"]`, mm)?.focus(); }, 0); return false; }
        const c = e.target.closest('[data-ck]'); if(c){ setTimeout(() => { if(c.checked) skip.delete(c.dataset.ck); else skip.add(c.dataset.ck); $('#mpChN').textContent = count();
          const box = c.closest('.mp-cbox'), key = box?.querySelector('[data-city]')?.dataset.city, sub = box?.querySelector('.mp-cck .mp-st > span');
          if(sub && key){ const cs = A.filter(s => keyOf(s)===key); sub.textContent = `${cs.filter(s => !skip.has(s.id)).length} of ${cs.length} restaurants`; } }, 0); return false; }
        return false; },
      onSave(){
        const f = fresh(it), tt = tripsOf(f).find(x => x.id===tid); if(!tt) return;
        const keepSkip = [...skip].filter(id => A.some(s => s.id===id && cities.has(keyOf(s))));
        const now = new Set(inTrip().map(s => s.id)), dropped = [...before].filter(id => !now.has(id) && planCount(tt, id));
        const apply = strip => editTrip(it, tid, x => { x.cities = [...cities]; x.skip = keepSkip; if(strip) x.plan = stripShops(plan(x), new Set(dropped)); },
          strip ? `Updated restaurants and took ${plural(dropped.reduce((a, id) => a + planCount(tt, id), 0), 'meal')} off the plan` : 'Restaurants updated');
        if(!dropped.length){ apply(false); return; }
        closeModal();
        const names = dropped.map(id => `${esc(shopOf(f, id)?.name || 'Restaurant')} (${planCount(tt, id)})`).join(', ');
        const d = openModal(`<h2 id="mTitle">Some of these are planned</h2><p class="note">${names} ${dropped.length===1 ? 'is' : 'are'} in this trip's meal plan. You can keep those meals in the plan, or take them off.</p>
          <div class="row-end mp-stack"><button class="btn" data-x="no">Back</button><button class="btn danger" data-x="strip">Take them off the plan</button><button class="pill" data-x="keep" autofocus>Keep those meals</button></div>`, {opener:op, wide:true});
        d.onclick = e => { const x = e.target.closest('[data-x]'); if(!x) return; closeModal(); if(x.dataset.x==='keep') apply(false); else if(x.dataset.x==='strip') apply(true); else listModal(it, tid, op, {cities:[...cities], skip:[...skip], q}); };
        return false; }});
    mm.oninput = e => { if(e.target.id==='mpChQ'){ q = e.target.value.trim().toLowerCase(); $('#mpChL').innerHTML = list(); } };
  }

  /* phone: tap + in a meal to pick a restaurant */
  function pickModal(it, t, date, meal, op){
    const uses = {}; slotsOf(t).forEach(x => (uses[x.sl.sid] ||= []).push(x));
    const list = [...tripShops(it, t)].sort((a, b) => (!!uses[a.id] - !!uses[b.id]) || (a.name || '').localeCompare(b.name || ''));
    const m = openModal(`<h2 id="mTitle">${esc(MEAL_NAME[meal])} · ${esc(dayLabel(date))}</h2>
      <input class="txt-in mp-q" type="search" id="mpPickQ" placeholder="Search restaurants" autocomplete="off" aria-label="Search restaurants">
      <div class="mp-pick" role="list">${list.map(s => `<button class="mp-shop${uses[s.id] ? ' is-used' : ''}" role="listitem" data-pick="${esc(s.id)}" data-text="${esc([s.name, s.area, s.city, s.cuisine].join(' ').toLowerCase())}">${kindIcon(s)}<span class="mp-st"><b>${esc(s.name)}</b><span>${esc([s.city, s.area, s.cuisine].filter(Boolean).join(' · ') || kindWord(s))}${uses[s.id] ? ' · planned ' + plural(uses[s.id].length, 'time') : ''}</span></span></button>`).join('') || '<p class="mp-none">No restaurants on this trip yet.</p>'}</div>
      <div class="row-end"><button class="btn" data-x="edit">${IC_EDIT}Edit list</button><button class="btn" data-x="new">${ICON.plus}New restaurant</button><button class="btn" data-x="no">Close</button></div>`, {opener:op, wide:true});
    m.oninput = e => { if(e.target.id==='mpPickQ'){ const q = e.target.value.trim().toLowerCase(); $$('[data-pick]', m).forEach(b => { b.hidden = !!q && !b.dataset.text.includes(q); }); } };
    m.onclick = e => { const p = e.target.closest('[data-pick]'); if(p){ closeModal(); addSlot(it, p.dataset.pick, date, meal); return; }
      const x = e.target.closest('[data-x]'); if(!x) return; closeModal(); if(x.dataset.x==='new') shopModal(it, null, op, {trip:t.id}); if(x.dataset.x==='edit') listModal(it, t.id, op); };
  }

  /* From a trip: leave a restaurant out of this trip only (meals already planned there stay in the plan) */
  function leaveOut(it, t, s){
    const n = planCount(t, s.id);
    editTrip(it, t.id, x => { x.skip = [...new Set([...(x.skip || []), s.id])]; }, `Left ${s.name || 'restaurant'} out of ${t.name || 'this trip'}${n ? '. Its ' + plural(n, 'planned meal') + (n===1 ? ' stays' : ' stay') + ' in the plan' : ''}`);
  }
  /* Delete a restaurant from the master list: it leaves every trip, and its planned meals come off (confirmed, with Undo) */
  async function deleteShop(it, s, op){
    const f = fresh(it), hits = tripsOf(f).map(t => ({t, n:planCount(t, s.id)})).filter(h => h.n), total = hits.reduce((a, h) => a + h.n, 0);
    const ok = await confirmModal({title:`Delete ${s.name || 'restaurant'}?`,
      body:`This removes it from the master list and every trip.${hits.length ? ` It's planned in ${plural(total, 'meal')}: ${hits.map(h => plural(h.n, 'meal') + ' in ' + esc(h.t.name || 'Untitled')).join(', ')}. Those meals come off the plan.` : ''} You can undo for a few seconds.`, action:'Delete restaurant', opener:op});
    if(!ok) return;
    const g = fresh(it), before = shopsOf(g), after = before.filter(y => y.id!==s.id), ids = new Set([s.id]);
    const T = retrip(tripsOf(g), before, after).map(t => planCount(t, s.id) ? {...t, plan:stripShops(plan(t), ids)} : t);
    save(it, {shops:after, trips:T}, `Deleted ${s.name || 'restaurant'}${total ? ' and ' + plural(total, 'planned meal') : ''}`);
  }
  /* rename a city (or give "no city yet" restaurants a city): trips keep the same restaurants */
  function renameCity(it, key, op){
    const l = cityLabel(it, key);
    promptModal({title:l.city ? `Rename ${l.city}` : `Set the city`, label:l.city ? 'City name' : `City for ${plural(byCityCount(it, key), 'restaurant')} with no city yet`, value:l.city, placeholder:'e.g. Tokyo', action:l.city ? 'Rename' : 'Set city', opener:op}).then(n => {
      if(n==null) return; n = n.trim(); if(n===l.city) return;
      const f = fresh(it), before = shopsOf(f), after = before.map(s => keyOf(s)===key ? {...s, city:n} : s), nk = key.split('|')[0] + '|' + norm(n);
      const T = retrip(tripsOf(f), before, after, null, [key, nk]);
      save(it, {shops:after, trips:T}, n ? `Renamed to ${n}` : 'City cleared');
    });
  }

  /* ---------- combining older meal planner pages (before beta.22) ---------- */
  const MIGRATED_ID = 'mealplannerv3';   /* fixed, so two devices combining at the same time write the same planner */
  const guessCity = area => { const a = (area || '').toLowerCase(); return CITIES.find(c => new RegExp('\\b' + c.toLowerCase() + '\\b').test(a)) || ''; };
  let migrating = false;
  async function migrate(){
    if(migrating || !S.loaded?.items) return;
    const old = S.items.filter(i => i.type==='meal' && i.v!==3); if(!old.length) return;
    migrating = true;
    try{
      const ex = itemById(MIGRATED_ID), shops = new Map(shopsOf(ex || {}).map(s => [s.id, clone(s)])), byName = new Map(), alias = {};
      for(const s of shops.values()) byName.set(norm(s.name) + '|' + keyOf(s), s.id);
      const add = (s, tz) => { if(alias[s.id] || shops.has(s.id)) return;
        const n = {...clone(s), country:(s.country || TZ_COUNTRY[tz] || '').trim(), city:(s.city || guessCity(s.area)).trim()};
        const k = norm(n.name) + '|' + keyOf(n);
        if(n.name && byName.has(k)){   /* the same restaurant copied into two trips: keep one, filling in anything it's missing */
          const c = shops.get(byName.get(k)); alias[s.id] = c.id;
          for(const f of ['area','cuisine','link','maps','notes']) if(!c[f] && n[f]) c[f] = n[f];
          if(n.kind==='reserve' && c.kind!=='reserve') c.kind = 'reserve';
          if((!c.rule || c.rule.type==='none') && n.rule && n.rule.type!=='none') c.rule = n.rule;
          return; }
        shops.set(n.id, n); byName.set(k, n.id); };
      const masters = old.filter(i => i.template), trips = old.filter(i => !i.template);
      masters.forEach(m => shopsOf(m).forEach(s => add(s, m.tz)));
      trips.forEach(t => shopsOf(t).forEach(s => add(s, t.tz)));
      const id = x => alias[x] || x, T = clone(tripsOf(ex || {})), A = [...shops.values()];
      for(const o of trips.sort((a, b) => (a.start || '').localeCompare(b.start || ''))){
        if(T.some(x => x.id===o.id)) continue;
        const m = o.src ? (old.find(x => x.id===o.src) || itemById(o.src)) : null, k = new Set(o.skip || []);
        const avail = new Set([...shopsOf(o).map(s => id(s.id)), ...(m ? shopsOf(m).filter(s => !k.has(s.id)).map(s => id(s.id)) : [])]);
        const P = clone(o.plan || {}); for(const d of Object.values(P)) for(const [mk] of MEALS) (d?.[mk] || []).forEach(sl => { sl.sid = id(sl.sid); });
        const cities = [...new Set(A.filter(s => avail.has(s.id)).map(keyOf))];
        T.push({id:o.id, name:o.name || 'Trip', start:o.start || '', end:o.end || '', tz:o.tz || 'Asia/Tokyo', meals:o.meals || ['b','l','d'], cities,
          skip:A.filter(s => cities.includes(keyOf(s)) && !avail.has(s.id)).map(s => s.id), plan:P});
      }
      const first = trips[0] || old[0];
      const item = {...(ex || buildItem('meal', 'Trip meal planner', first.folderId || '')), id:MIGRATED_ID, v:3, shops:A, trips:T};
      if(!ex){ Object.assign(item, {order:first.order ?? item.order, nav:first.nav ?? item.nav, created:first.created || item.created}); }
      delete item.template; delete item.src; delete item.skip; delete item.plan; delete item.start; delete item.end; delete item.tz; delete item.meals;
      if(await docSet('items', item) === false){ migrating = false; return; }
      old.forEach(o => docDel('items', o.id));
      if(old.some(o => o.id===S.route.id)){ const o = old.find(x => x.id===S.route.id); if(!o.template) pickTrip(item, o.id); else u(item).view = 'master'; go('i-' + MIGRATED_ID); }
      else render(true);
      toast(`Your meal plans are now in one planner: ${plural(T.length, 'trip')} and a master list of ${plural(A.length, 'restaurant')}.`);
    } finally { migrating = false; }
  }

  /* ---------- events ---------- */
  function click(e, it){
    const t = curTrip(it), a = e.target.closest('[data-mp-act]');
    if(a){ const v = a.dataset.mpAct;
      if(v==='addshop') return shopModal(it, null, a, u(it).view==='master' ? {key:a.dataset.key || ''} : {trip:t?.id});
      if(v==='trip') return tripModal(it, t, a);
      if(v==='newtrip') return tripModal(it, null, a);
      if(v==='master'){ u(it).view = 'master'; render(true); restoreFocus('[data-mp-act="back"]'); window.scrollTo?.(0, 0); return; }
      if(v==='back'){ u(it).view = 'trip'; render(true); restoreFocus('[data-mp-act="master"]'); return; }
      if(v==='editlist') return t && listModal(it, t.id, a);
      if(v==='renamecity') return renameCity(it, a.dataset.key, a);
      if(v==='list'){ const l = $('.mp-list'); l?.classList.toggle('open'); u(it).open = !!l?.classList.contains('open'); a.setAttribute('aria-expanded', String(u(it).open)); if(u(it).open) l.scrollIntoView({block:'start', behavior:RM ? 'auto' : 'smooth'}); return; }
      if(v==='dropmissing'){ const n = missingCount(it, t); if(!n) return; return editPlan(it, P => { for(const d of Object.values(P)) for(const [k] of MEALS) if(d[k]) d[k] = d[k].filter(x => shopOf(fresh(it), x.sid)); }, `Took ${plural(n, 'missing meal')} off the plan`); }
    }
    const mb = e.target.closest('[data-mp-meal]'); if(mb && t){ const k = mb.dataset.mpMeal, cur = shown(t).map(x => x[0]), next = cur.includes(k) ? cur.filter(x => x!==k) : MEALS.map(x => x[0]).filter(x => x===k || cur.includes(x));
      if(!next.length) return toast('Keep at least one meal showing'); editTrip(it, t.id, x => { x.meals = next; }); refocus(`[data-mp-meal="${k}"]`); return; }
    const f = e.target.closest('[data-mp-f]'); if(f){ u(it).f = f.dataset.mpF; render(true); restoreFocus(`[data-mp-f="${f.dataset.mpF}"]`); return; }
    const mf = e.target.closest('[data-mp-mf]'); if(mf){ u(it).mf = mf.dataset.mpMf; render(true); restoreFocus(`[data-mp-mf="${mf.dataset.mpMf}"]`); return; }
    const ed = e.target.closest('[data-edit-shop]'); if(ed){ const s = shopOf(it, ed.dataset.editShop); if(s) shopModal(it, s, ed, u(it).view==='master' ? {} : {trip:t?.id}); return; }
    const ad = e.target.closest('[data-add]'); if(ad && t){ const [d, m] = ad.dataset.add.split('|'); if(!tripShops(it, t).length) return listModal(it, t.id, ad); return pickModal(it, t, d, m, ad); }
    const ch = e.target.closest('[data-slot]'); if(ch && ch.closest('.mp-grid') && t){ slotModal(it, t, ch.dataset.slot, ch); return; }
  }
  function input(e, it){
    if(e.target.matches('[data-mp-trip]')){ const v = e.target.value;
      if(v===NEW){ e.target.value = curTrip(it)?.id || ''; return tripModal(it, null, e.target); }
      pickTrip(it, v); u(it).q = ''; render(true); restoreFocus('[data-mp-trip]'); return; }
    if(e.target.matches('[data-mp-q]')){ u(it).q = e.target.value; const box = $('[data-shops]'); if(!box) return;
      const tmp = document.createElement('div'); tmp.innerHTML = listHTML(it, curTrip(it)); box.innerHTML = tmp.querySelector('[data-shops]').innerHTML; return; }
    if(e.target.matches('[data-mp-mq]')){ u(it).mq = e.target.value; const box = $('[data-mv-body]'); if(box) box.innerHTML = masterBody(it); }
  }
  function keydown(e, it){
    const dh = e.target.closest?.('[data-dh]');
    if(dh && (e.key==='ArrowUp' || e.key==='ArrowDown')){ e.preventDefault(); const i = +dh.dataset.dh, j = i + (e.key==='ArrowUp' ? -1 : 1); if(j < 0 || j >= tripDays(curTrip(it)).length) return; moveDay(it, i, j); refocus(`[data-dh="${j}"]`); return; }
    const ch = e.target.closest?.('[data-slot]'), t = curTrip(it);
    if(ch && t && (e.key==='Enter' || e.key===' ')){ e.preventDefault(); slotModal(it, t, ch.dataset.slot, ch); return; }
    if(ch && (e.key==='Delete' || e.key==='Backspace')){ e.preventDefault(); removeSlot(it, ch.dataset.slot); return; }
  }

  /* ---------- outside this page ---------- */
  /* bookings that need you: open now, or opening within 7 days (for Home and the sidebar count) */
  function alerts(it){
    if(it.v!==3) return [];
    return tripsOf(it).flatMap(t => slotsOf(t).map(x => { const s = shopOf(it, x.sl.sid); const st = s && state(t, s, x.sl, x.date); return st && (st.k==='open' || st.k==='soon') ? {...x, s, st, t} : null; }).filter(Boolean))
      .sort((a, b) => (a.st.o || 0) - (b.st.o || 0));
  }
  function homeRows(){
    const out = [];
    for(const it of S.items.filter(i => i.type==='meal')){ const many = tripsOf(it).length > 1;
      for(const x of alerts(it)){
        const n = x.st.k==='open' ? 0 : Math.max(0, dayDiff(ymd(new Date(x.st.o))));
        out.push({kind:'row', date:x.st.k==='open' ? today() : ymd(new Date(x.st.o)), n, title:(x.st.k==='open' ? 'Book ' : 'Booking opens: ') + x.s.name,
          what:(many ? (x.t.name || 'Trip') + ' · ' : '') + `${dayLabel(x.date)} ${MEAL_NAME[x.meal].toLowerCase()}` + (x.st.k==='soon' ? ` · ${whenText(x.st.o, tzOf(x.t))} ${abbr(tzOf(x.t))}` : ''), item:it, coll:it});
      }
    }
    return out;
  }
  const openCount = it => alerts(it).filter(x => x.st.k==='open').length;

  return {wide:true, render:view, click, input, keydown, homeRows, openCount, migrate, parseRule, opensAt,
    newShortcut(it, op){ const t = curTrip(it); shopModal(it, null, op, u(it).view==='master' || !t ? {} : {trip:t.id}); }, focusStart(){}};
})();
