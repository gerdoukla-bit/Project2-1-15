/* Block: trips-list  v1.1.0  (D01: past offers hidden by default, applied-filter chips, clear all, empty-result help, aria)
 * The trip CARD and the TRIPS LIST page (filters, sort, search, results grid).
 * Slots   trips.card  ctx {trip}            one trip card (used by the list, the home page, "similar trips", the account page)
 *         page.trips  ctx {cat}             the whole list page, #/trips and #/trips/<category>
 * Page extras (api.x.trips): L() t esc CATS F(shared filter state) trips() cos() co nextSeed pic isSoon isFull soonDays tripName durTxt priceBlock priceRows egpOf inCmp toggleCmp byWijha LISTED_TXT go logSearch
 * Look: css/cards.css, css/filters.css.   Tests: node tests/trips-list-test.js ; REF=<older index.html> HASHES='#/trips,#/trips/umrah' node tests/same-render-test.js
 * If this block is off, the page shows a plain list of links (see listFallback in index.html).
 */
(function () {
  var X = function (api) { return api.x && api.x.trips; };

  function card(ctx, api) {
    var x = X(api), t_ = ctx.trip, L = x.L(), t = x.t, esc = x.esc, CATS = x.CATS, co = x.co, nextSeed = x.nextSeed, pic = x.pic, isSoon = x.isSoon, isFull = x.isFull,
        tripName = x.tripName, durTxt = x.durTxt, priceBlock = x.priceBlock, priceRows = x.priceRows, inCmp = x.inCmp, byWijha = x.byWijha, LISTED_TXT = x.LISTED_TXT;
 const c=co(t_.co)||{ar:'—',en:'—',verified:false}; const s=nextSeed();
 return `<a class="card" href="#/trip/${t_.id}">
  <div class="img">${pic(t_.cover,t_.art,s)}
    <span class="cat">${CATS[t_.cat].icon} ${L==='ar'?CATS[t_.cat].ar:CATS[t_.cat].en}</span>
    ${(L==='ar'?t_.destAr:t_.dest)?`<span class="cityname">📍 ${esc(L==='ar'?t_.destAr:t_.dest)}</span>`:''}
    ${t_.sample?`<span class="flag sample">${t_.expired?(L==='ar'?'تجريبي · منتهي':'Sample · expired'):(L==='ar'?'عرض تجريبي':'Sample offer')}</span>`:''}
    ${!t_.expired&&isSoon(t_)?`<span class="flag soon">${t('soon')}</span>`:isFull(t_)?`<span class="flag full">${t('full')}</span>`:''}
    <button class="cmpbtn ${inCmp(t_.id)?'on':''}" type="button" aria-pressed="${inCmp(t_.id)?'true':'false'}" aria-label="${esc((inCmp(t_.id)?(L==='ar'?'إزالة من المقارنة: ':'Remove from compare: '):(L==='ar'?'أضف للمقارنة: ':'Add to compare: '))+tripName(t_,L))}" data-wb-click="trips-list.cmp|${t_.id}" title="${L==='ar'?'أضف للمقارنة':'Add to compare'}">${inCmp(t_.id)?'✓':'⇄'}</button></div>
  <div class="body">
    <div class="ttl">${esc(tripName(t_,L))}</div>
    <div class="co">${esc(L==='ar'?c.ar:c.en)}${c.verified?' <span class="vf">✓</span>':''}${byWijha(t_)?` <span class="by-w" title="${esc(LISTED_TXT())}">${L==='ar'?'· جمعته وجهة':'· listed by Wijha'}</span>`:''}</div>
    <div class="meta">${durTxt(t_)[0]?`<span>🗓 ${durTxt(t_)[0]}</span>`:''}<span>📍 ${esc(L==='ar'?t_.regionAr:t_.region)}</span>${t_.flightsIncluded?`<span>✈ ${t('inc_yes')}</span>`:''}</div>
    <div class="pr">${priceBlock(t_)}<span class="cta">${t('view')} →</span></div>${Wijha.html('trip.fresh',{trip:t_,variant:'card',hasPrice:!!priceRows(t_)[0]},{quiet:true})}
  </div></a>`;

  }

  function page(ctx, api) {
    var x = X(api), L = x.L(), t = x.t, esc = x.esc, CATS = x.CATS, F = x.F, COS = x.cos(), rows0 = rowsFor(api);
 const subs=F.cat?CATS[F.cat].subs:null;
 return `<div class="wrap">
  <div class="head"><h1>${F.cat?(L==='ar'?CATS[F.cat].ar:CATS[F.cat].en):t('nav_offers')}</h1></div>
  <div class="filters">
   ${['','abroad','umrah','hajj'].map(c=>`<button class="chip ${F.cat===c?'on':''}" aria-pressed="${F.cat===c?'true':'false'}" data-wb-click="trips-list.go|#/trips${c?'/'+c:''}">${c?(L==='ar'?CATS[c].ar:CATS[c].en):t('all')}</button>`).join('')}${Wijha.html('trips.request-cta',{},{quiet:true})}
   <span class="divider"></span>
   <select aria-label="${t('company')}" data-wb-change="trips-list.co"><option value="">${t('company')}: ${t('all')}</option>${COS.map(c=>`<option value="${c.id}" ${F.co===c.id?'selected':''}>${esc(L==='ar'?c.ar:c.en)}</option>`).join('')}</select>
   <select aria-label="${L==='ar'?'الترتيب':'Sort'}" data-wb-change="trips-list.sort">${[['asc',t('sort_low')],['desc',t('sort_high')],['soon',t('sort_soon')]].map(o=>`<option value="${o[0]}" ${F.sort===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select>
   <input type="search" aria-label="${t('search')}" value="${esc(F.q)}" placeholder="${t('search')}" data-wb-input="trips-list.q">
   <span class="count" id="cnt" aria-live="polite">${countText(api, rows0)}</span>
  </div>
  <div class="filters subrow" id="applied">${appliedHtml(api)}</div>
  ${subs?`<div class="filters subrow"><button class="chip sm ${!F.sub?'on':''}" data-wb-click="trips-list.sub|">${t('all')}</button>
   ${Object.entries(subs).map(([k,v])=>`<button class="chip sm ${F.sub===k?'on':''}" data-wb-click="trips-list.sub|${k}">${L==='ar'?v.ar:v.en}</button>`).join('')}</div>`:''}
  <div class="grid" id="grid">${gridHtml(api, rows0)}</div></div>`;
  }

  /* the filtered + sorted rows for the current filter state F */
  function rowsFor(api) {
    var X_ = X(api), F = X_.F, TRIPS = X_.trips(), co = X_.co, tripName = X_.tripName, soonDays = X_.soonDays, egpOf = X_.egpOf, priceRows = X_.priceRows;
    var norm = function (s) { return String(s || '').replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).toLowerCase(); };
    var rows = TRIPS.filter(function (x) { return (!F.cat || x.cat === F.cat) && (!F.sub || x.sub === F.sub) && (!F.co || x.co === F.co); });
    /* D01-03: past (expired) offers are hidden unless the visitor asks for them; counts are kept for the summary line */
    var pastN = rows.filter(function (x) { return x.expired; }).length;
    if (!F.past) rows = rows.filter(function (x) { return !x.expired; });
    if (F.q) { var q = norm(F.q); rows = rows.filter(function (x) { return norm(tripName(x, 'ar') + tripName(x, 'en') + x.dest + x.destAr + co(x.co).ar + co(x.co).en).includes(q); }); }
    var first = function (x) { var r = priceRows(x)[0]; return r ? egpOf(x, r[0]) : null; };
    rows.sort(function (a, b) {
      return (!!a.expired - !!b.expired) || (F.sort === 'soon' ? soonDays(a) - soonDays(b)
        : F.sort === 'asc' ? ((first(a) == null ? 9e9 : first(a)) - (first(b) == null ? 9e9 : first(b)))
        : ((first(b) == null ? 0 : first(b)) - (first(a) == null ? 0 : first(a))));
    });
    window.__rowsN = rows.length; rows.pastN = pastN; return rows;
  }
  function T2(api, ar, en) { return X(api).L() === 'ar' ? ar : en; }
  /* D01-13: when nothing matches, say why and offer ways out instead of a dead end */
  function emptyHtml(api, rows) {
    var x = X(api), F = x.F, any = F.q || F.co || F.sub || F.cat, out = '<div class="panel" style="grid-column:1/-1;text-align:center;padding:28px 18px"><p class="lead">' + x.t('nores') + '</p><div class="acts" style="justify-content:center;flex-wrap:wrap">';
    if (any) out += '<button class="btn btn-primary" data-wb-click="trips-list.clear">' + T2(api, 'امسح كل عوامل التصفية', 'Clear all filters') + '</button>';
    if (!F.past && rows.pastN) out += '<button class="btn btn-ghost" data-wb-click="trips-list.past|1">' + T2(api, 'اعرض العروض المنتهية (' + rows.pastN + ')', 'Show past offers (' + rows.pastN + ')') + '</button>';
    out += '<a class="btn btn-ghost" href="#/request">' + T2(api, 'اطلب رحلة مخصّصة', 'Request a tailored trip') + '</a></div></div>';
    return out;
  }
  function gridHtml(api, rows) {
    return rows.map(function (r) { return Wijha.html('trips.card', { trip: r }, { quiet: true }); }).join('') || emptyHtml(api, rows);
  }
  /* D01-03: "12 trips · 5 past offers hidden" so the active / past split is visible */
  function countText(api, rows) {
    var x = X(api), F = x.F, n = rows.length + ' ' + x.t('results');
    if (!F.past && rows.pastN) n += ' · ' + T2(api, rows.pastN + ' منتهية مخفية', rows.pastN + ' past hidden');
    return n;
  }
  /* D01-08/D01-13: every filter that is on is shown as a chip with its own ×, plus "clear all" and the past-offers switch */
  function appliedHtml(api) {
    var x = X(api), F = x.F, esc = x.esc, L = x.L(), CATS = x.CATS, chips = [];
    var chip = function (label, act) { return '<button class="chip sm on" data-wb-click="trips-list.' + act + '" aria-label="' + esc(T2(api, 'إزالة ', 'Remove ') + label) + '">' + esc(label) + ' ×</button>'; };
    if (F.co) { var c = x.co(F.co); chips.push(chip(T2(api, 'الشركة: ', 'Company: ') + (c ? (L === 'ar' ? c.ar : c.en) : ''), 'unco')); }
    if (F.q) chips.push(chip(T2(api, 'بحث: ', 'Search: ') + F.q, 'unq'));
    if (F.sub && F.cat && CATS[F.cat] && CATS[F.cat].subs[F.sub]) chips.push(chip(L === 'ar' ? CATS[F.cat].subs[F.sub].ar : CATS[F.cat].subs[F.sub].en, 'sub|'));
    var out = chips.join('');
    if (chips.length > 1) out += '<button class="chip sm" data-wb-click="trips-list.clear">' + T2(api, 'امسح الكل', 'Clear all') + '</button>';
    out += '<label class="chip sm" style="cursor:pointer"><input type="checkbox" data-wb-change="trips-list.past" ' + (F.past ? 'checked' : '') + '> ' + T2(api, 'أظهر العروض المنتهية', 'Show past offers') + '</label>';
    return out;
  }
  function draw(api) {
    var rows = rowsFor(api), g = document.getElementById('grid'), c = document.getElementById('cnt'), a = document.getElementById('applied');
    if (g) g.innerHTML = gridHtml(api, rows); if (c) c.textContent = countText(api, rows); if (a) a.innerHTML = appliedHtml(api);
    document.querySelectorAll('.filters.subrow .chip.sm[data-wb-click^="trips-list.sub|"]').forEach(function (b) { if (b.closest('#applied')) return; var k = b.getAttribute('data-wb-click').split('|')[1] || ''; b.classList.toggle('on', k === (X(api).F.sub || '')); });
  }

  Wijha.block('trips-list', {
    version: '1.1.0',
    slots: {
      'trips.card': function (ctx, api) { return card(ctx || {}, api); },
      'page.trips': function (ctx, api) { return page(ctx || {}, api); }
    },
    actions: {
      cmp: function (a, el, ev, api) { X(api).toggleCmp(a, ev); },
      go: function (a, el, ev, api) { X(api).go(a); },
      co: function (a, el, ev, api) { X(api).F.co = el.value; draw(api); },
      sort: function (a, el, ev, api) { X(api).F.sort = el.value; draw(api); },
      q: function (a, el, ev, api) { X(api).F.q = el.value; draw(api); X(api).logSearch(); },
      sub: function (a, el, ev, api) { X(api).F.sub = a || ''; draw(api); },
      unco: function (a, el, ev, api) { X(api).F.co = ''; var s = document.querySelector('select[data-wb-change="trips-list.co"]'); if (s) s.value = ''; if (/co=/.test(location.hash)) { history.replaceState(null, '', location.hash.replace(/[?&]co=[^&]*/, '')); } draw(api); },
      unq: function (a, el, ev, api) { X(api).F.q = ''; var i = document.querySelector('input[data-wb-input="trips-list.q"]'); if (i) i.value = ''; draw(api); },
      past: function (a, el, ev, api) { X(api).F.past = a === '1' ? true : !!(el && el.checked); draw(api); },
      clear: function (a, el, ev, api) { var F = X(api).F; F.q = ''; F.co = ''; F.sub = ''; if (/co=/.test(location.hash)) history.replaceState(null, '', location.hash.replace(/[?&]co=[^&]*/, ''));
        var s = document.querySelector('select[data-wb-change="trips-list.co"]'); if (s) s.value = ''; var i = document.querySelector('input[data-wb-input="trips-list.q"]'); if (i) i.value = ''; draw(api); }
    }
  });
})();
