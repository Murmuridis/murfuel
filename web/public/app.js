/* MurFuel — веб-версия. Те же данные, что и в APK: /api/stations и /api/refs. */
(function () {
  'use strict';

  const FLAGS = { NL: '🇳🇱', BE: '🇧🇪', DE: '🇩🇪', FR: '🇫🇷' };
  const NAMES = { NL: 'Нидерланды', BE: 'Бельгия', DE: 'Германия', FR: 'Франция' };
  const FUEL = { e10: '95 E10', e5: '95 E5 (Super)' };
  const SRC = {
    'prix-carburants': 'prix-carburants.gouv.fr',
    tankerkoenig: 'Tankerkönig (MTS-K)',
    anwb: 'карта ANWB',
    osm: 'OpenStreetMap',
  };
  const DEFAULT = { lat: 51.6167, lng: 5.5486, name: 'Veghel' };
  const APK = 'https://github.com/Murmuridis/murspeed/releases/tag/latest';

  const store = {
    get(k, d) { try { const v = localStorage.getItem('mf_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('mf_' + k, JSON.stringify(v)); } catch (e) { /* приватный режим */ } },
  };

  const S = {
    fuel: 'e10', // показываем только 95 E10
    r: store.get('r', 10),
    sort: store.get('sort', 'price'),
    nav: store.get('nav', 'ask'),
    place: store.get('place', null), // null = GPS
    center: null,
    data: null,
    refs: null,
    loading: false,
    error: null,
    tab: 'map',
    theme: store.get('theme', 'auto'), // auto | day | night
    showBest: store.get('showBest', false),
  };

  // общий объект для extra.js (темы, парковки, советы, тест, моё положение)
  const MF = window.MF = {
    S: S, mapHooks: [], mapObj: null,
    mapReady(m) { MF.mapObj = m; MF.mapHooks.forEach((f) => f(m)); },
    onMap(f) { MF.mapHooks.push(f); if (MF.mapObj) f(MF.mapObj); },
    syncTabs() {
      const b = document.getElementById('tabBestBtn');
      if (b) b.style.display = S.showBest ? '' : 'none';
      if (!S.showBest && S.tab === 'best') { const m = document.querySelector('#tabs [data-t="map"]'); if (m) m.click(); }
    },
  };

  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (p) => (p == null ? '—' : p.toFixed(3).replace('.', ','));
  const km = (d) => (d < 1 ? Math.round(d * 1000) + ' м' : d.toFixed(1).replace('.', ',') + ' км');
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function ago(iso) {
    if (!iso) return '';
    const t = Date.parse(iso);
    if (!t) return '';
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'только что';
    if (m < 60) return m + ' мин назад';
    const h = Math.round(m / 60);
    if (h < 24) return h + ' ч назад';
    return Math.round(h / 24) + ' дн назад';
  }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toast.h);
    toast.h = setTimeout(() => t.classList.remove('on'), 2600);
  }

  // ---------- оценка цены цветом ----------
  function tiers(list) {
    const ps = list.filter((s) => s.price != null).map((s) => s.price).sort((a, b) => a - b);
    if (!ps.length) return () => 'none';
    const q = (f) => ps[Math.min(ps.length - 1, Math.floor(f * ps.length))];
    const a = q(0.33), b = q(0.66);
    return (p) => (p == null ? 'none' : p <= a ? 'good' : p <= b ? 'mid' : 'bad');
  }
  // Для индикативных цен ANWB цвет берём из уровня ANWB (1 дёшево … 3 дорого), как на их карте.
  const TIERCLS = { 1: 'good', 2: 'mid', 3: 'bad' };
  // Неточные цены (NL, BE) цифрой не показываем: только оценка — цвет и €, €€, €€€.
  const stCls = (tier, s) => (!s.exact && s.price != null ? TIERCLS[s.band] || TIERCLS[s.tier] || tier(s.price) : tier(s.price));
  const BANDS = { good: ['€', 'норма'], mid: ['€€', 'средне'], bad: ['€€€', 'дорого'] };
  const priceTxt = (tier, s) => (s.price == null ? '—' : s.exact ? fmt(s.price) : (BANDS[stCls(tier, s)] || ['≈'])[0]);
  const bandWord = (tier, s) => (BANDS[stCls(tier, s)] || ['', 'неизвестно'])[1];

  // ---------- навигация ----------
  function navLinks(s) {
    const ll = `${s.lat},${s.lng}`;
    return {
      waze: `https://waze.com/ul?ll=${ll}&navigate=yes`,
      google: `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=driving`,
      apple: `https://maps.apple.com/?daddr=${ll}&dirflg=d`,
    };
  }
  function goNav(s, app) {
    const l = navLinks(s);
    window.location.href = l[app] || l.google;
  }

  // ---------- место ----------
  function setPlaceName(n) { $('#placeName').textContent = n; }

  function locate() {
    return new Promise((resolve) => {
      if (S.place) { resolve(S.place); return; }
      if (!navigator.geolocation) { resolve({ ...DEFAULT, name: DEFAULT.name + ' (по умолчанию)' }); return; }
      setPlaceName('Определяю место…');
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, name: 'Рядом со мной', gps: true }),
        () => { toast('Нет доступа к геопозиции — показываю Veghel'); resolve({ ...DEFAULT, name: DEFAULT.name + ' (по умолчанию)' }); },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 }
      );
    });
  }

  // ---------- данные ----------
  async function load() {
    S.loading = true;
    S.error = null;
    render();
    try {
      S.center = await locate();
      setPlaceName(S.center.name);
      const q = `lat=${S.center.lat.toFixed(5)}&lng=${S.center.lng.toFixed(5)}&r=${S.r}&fuel=${S.fuel}`;
      const [st, rf] = await Promise.all([
        fetch('/api/stations?' + q).then((r) => { if (!r.ok) throw new Error('сервер: ' + r.status); return r.json(); }),
        fetch('/api/refs?fuel=' + S.fuel).then((r) => r.json()).catch(() => null),
      ]);
      S.data = st;
      S.refs = rf;
    } catch (e) {
      S.error = String(e.message || e);
    }
    S.loading = false;
    render();
  }

  // ---------- отрисовка ----------
  function render() {
    renderBest();
    renderNear();
    if (S.tab === 'map') renderMap();
    renderMore();
  }

  function skeleton(n) { return Array.from({ length: n }, () => '<div class="skel"></div>').join(''); }

  function priced(list) { return (list || []).filter((s) => s.price != null); }

  function renderBest() {
    const el = $('#tab-best');
    if (S.loading && !S.data) { el.innerHTML = skeleton(5); return; }
    if (S.error && !S.data) { el.innerHTML = `<div class="empty">Не удалось загрузить цены.<br><small>${esc(S.error)}</small><br><br><button class="btn" id="retry">Повторить</button></div>`; $('#retry').onclick = load; return; }
    if (!S.data) { el.innerHTML = ''; return; }
    const list = S.data.stations;
    const P = priced(list);
    const exact = P.filter((s) => s.exact);
    const tier = tiers(list);
    let h = '';
    const top = exact[0] || P[0];
    if (top) {
      const prices = P.map((s) => s.price).sort((a, b) => a - b);
      const med = prices[Math.floor(prices.length / 2)];
      const save = top.exact ? (med - top.price) * 50 : 0;
      h += `<div class="card hero">
        <div class="k">Дешевле всего в радиусе ${S.r} км ${top.exact ? '' : '<span class="badge ax" style="background:rgba(255,255,255,.2);color:#fff">точной цены нет</span>'}</div>
        ${top.exact ? `<div class="price">${fmt(top.price)} <small>€/л</small></div>` : `<div class="price">${bandWord(tier, top)} <small>${priceTxt(tier, top)}</small></div>`}
        <div class="who">${FLAGS[top.c] || ''} ${esc(top.name)}</div>
        <div class="meta">${esc(top.addr)} · ${km(top.dist)} · ${FUEL[top.fuel]}${top.upd ? ' · ' + ago(top.upd) : ''}</div>
        ${save >= 0.5 ? `<div class="meta">На 50 л экономия ≈ ${save.toFixed(2).replace('.', ',')} € против средней цены рядом</div>` : ''}
        <button class="go" data-id="${esc(top.id)}">Поехать сюда →</button>
      </div>`;
      const ax = P.find((s) => !s.exact);
      if (exact.length && ax && ax.price < top.price - 0.005) {
        h += `<div class="card"><div class="note"><span class="badge ax">≈</span> Возможно дешевле: ${FLAGS[ax.c]} ${esc(ax.name)}, ${km(ax.dist)} — оценка «${bandWord(tier, ax)}». Точной цены нет, только оценка по данным ANWB, проверьте на месте.</div></div>`;
      }
    } else {
      h += `<div class="card"><div class="empty">В радиусе ${S.r} км нет заправок с ценой.<br>Увеличьте радиус или выберите другое место.</div></div>`;
    }

    for (const c of ['NL', 'BE', 'DE', 'FR']) {
      const inC = P.filter((s) => s.c === c);
      const best = inC[0];
      const anyC = list.some((s) => s.c === c);
      let sub;
      if (best) sub = `${esc(best.name)} · ${km(best.dist)}${best.exact ? '' : ' · <span class="badge ax">≈</span>'}`;
      else if (anyC) sub = 'Заправки есть, цен нет';
      else sub = (S.data.countries || []).includes(c) ? 'В радиусе нет заправок' : 'Вне радиуса';
      h += `<div class="card"><div class="ctry" ${best ? `data-id="${esc(best.id)}" style="cursor:pointer"` : ''}>
        <div class="flag">${FLAGS[c]}</div>
        <div><h4>${NAMES[c]}</h4><div class="s">${sub}</div></div>
        <div class="p ${best ? stCls(tier, best) : 'none'}">${best ? priceTxt(tier, best) : '—'}</div></div>
        ${refLine(c)}</div>`;
    }
    h += `<p class="note">Цены: Франция и Германия — официальные данные; Нидерланды и Бельгия — точных цен нет, показываем только оценку цветом (€ норма, €€ средне, €€€ дорого): цены ANWB сопоставлены со средней ценой по стране и уровнем ANWB. ${S.data.ts ? 'Обновлено ' + new Date(S.data.ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : ''}</p>`;
    el.innerHTML = h;
    bindStations(el);
  }

  function refLine(c) {
    const R = S.refs && S.refs[c];
    if (!R || (R.error && !R.types)) return '';
    if (c === 'NL' && R.types && R.types.unmanned) {
      const T = R.types;
      const mo = T.month ? ' ' + T.month.slice(5, 7) + '.' + T.month.slice(0, 4) : '';
      return `<div class="ref"><span>Средняя за месяц${mo} (CBS): автомат ${fmt(T.unmanned)} · обычная ${fmt(T.manned)} · автобан ${fmt(T.highway)}</span></div>` + (R.price ? `<div class="ref"><span>Средняя по стране (CBS${R.date ? ', ' + R.date.slice(8, 10) + '.' + R.date.slice(5, 7) : ''})</span><b>${fmt(R.price)}</b></div>` : '');
    }
    if (c === 'NL' && R.price) return `<div class="ref"><span>Средняя по стране (CBS${R.date ? ', ' + R.date.slice(8, 10) + '.' + R.date.slice(5, 7) : ''})</span><b>${fmt(R.price)}</b></div>`;
    if (c === 'BE' && R.price) return `<div class="ref"><span>Максимальная цена по закону${R.date ? ' (' + R.date.slice(8, 10) + '.' + R.date.slice(5, 7) + ')' : ''}</span><b>${fmt(R.price)}</b></div>`;
    if (c === 'FR' && R.cheapest && R.cheapest[0]) {
      const s = R.cheapest[0];
      return `<div class="ref" data-ref="${esc(s.id)}" style="cursor:pointer"><span>Дешевле всего во Франции: ${esc(s.name)}</span><b>${fmt(s.price)}</b></div>`;
    }
    if (c === 'DE') return `<div class="ref"><span>Цены в Германии меняются много раз в день</span></div>`;
    return '';
  }

  function renderNear() {
    const el = $('#nearList');
    if (S.loading && !S.data) { el.innerHTML = skeleton(8); $('#nearCount').textContent = ''; return; }
    if (!S.data) { el.innerHTML = ''; return; }
    let list = S.data.stations.slice();
    if (S.sort === 'dist') list.sort((a, b) => a.dist - b.dist);
    const tier = tiers(list);
    $('#nearCount').textContent = `${list.length} заправок · ${S.r} км`;
    if (!list.length) { el.innerHTML = `<div class="empty">Ничего не найдено в радиусе ${S.r} км.</div>`; return; }
    // ближайшая заправка с нормальной ценой (категория «норма»), как виджет в приложении
    const ng = list.filter((s) => s.price != null && s.open !== false && stCls(tier, s) === 'good').sort((a, b) => a.dist - b.dist)[0];
    const ngHtml = ng ? `<button class="row near-good" data-id="${esc(ng.id)}" style="grid-template-columns:1fr">
        <div><div class="k">Ближайшая с нормальной ценой · ${km(ng.dist)}</div>
        <div class="t"><b>${FLAGS[ng.c] || ''} ${esc(ng.name)}</b><span>${priceTxt(tier, ng)}</span></div></div></button>` : '';
    el.innerHTML = ngHtml + list.slice(0, 200).map((s) => `
      <button class="row" data-id="${esc(s.id)}">
        <div class="pr ${stCls(tier, s)}">${priceTxt(tier, s)}</div>
        <div style="min-width:0"><div class="nm">${esc(s.name)} ${s.exact ? '' : s.price != null ? '<span class="badge ax">≈</span>' : ''}${s.open === false ? ' <span class="badge cl">закрыто</span>' : ''}</div>
          <div class="ad">${esc(s.addr)}${s.price != null ? ' · ' + FUEL[s.fuel] : ''}${s.upd ? ' · ' + ago(s.upd) : ''}</div></div>
        <div class="ds"><div class="f">${FLAGS[s.c] || ''}</div>${km(s.dist)}</div>
      </button>`).join('');
    bindStations(el);
  }

  function bindStations(el) {
    $$('[data-id]', el).forEach((b) => {
      b.onclick = (ev) => {
        const s = byId(b.getAttribute('data-id'));
        if (!s) return;
        if (b.classList.contains('go') && S.nav !== 'ask') { goNav(s, S.nav); return; }
        ev.stopPropagation();
        openStation(s);
      };
    });
    $$('[data-ref]', el).forEach((b) => {
      b.onclick = () => {
        const s = (S.refs.FR.cheapest || []).find((x) => x.id === b.getAttribute('data-ref'));
        if (s) openStation({ ...s, dist: S.center ? hav(S.center.lat, S.center.lng, s.lat, s.lng) : null });
      };
    });
  }

  function hav(a, b, c, d) {
    const R = 6371, t = Math.PI / 180;
    const x = Math.sin(((c - a) * t) / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin(((d - b) * t) / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }

  function byId(id) { return S.data && S.data.stations.find((s) => s.id === id); }

  // ---------- карточка станции ----------
  function openSheet(el) { $('#sheetBg').style.display = 'block'; el.classList.add('on'); }
  function closeSheets() { $('#sheetBg').style.display = 'none'; $$('.sheet').forEach((s) => s.classList.remove('on')); }

  function openStation(s) {
    const l = navLinks(s);
    const tr = tiers((S.mapData || S.data || {}).stations || []);
    const exactUrl = s.c === 'NL' || s.c === 'BE' ? `https://www.anwb.nl/verkeer/routeplanner?types=FUEL_STATION&latitude=${s.lat.toFixed(6)}&longitude=${s.lng.toFixed(6)}&zoom=16&expoints=rp_map` : s.c === 'NL' ? 'https://www.anwb.nl/auto/brandstof' : s.c === 'BE' ? 'https://www.carbu.com/belgique/' : s.c === 'DE' ? 'https://www.clever-tanken.de/' : 'https://www.prix-carburants.gouv.fr/';
    const gm = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([s.name, s.addr].filter(Boolean).join(', '))}`;
    const extra = s.c === 'BE' ? ` · <a href="https://petromap.eu/country/be" target="_blank" rel="noopener">Petromap</a> · <a href="https://fuelradar.be/" target="_blank" rel="noopener">FuelRadar</a>` : '';
    $('#sheet').innerHTML = `
      <h3>${FLAGS[s.c] || ''} ${esc(s.name)}</h3>
      <div class="note">${esc(s.addr)}${s.dist != null ? ' · ' + km(s.dist) : ''}</div>
      <div class="big ${s.exact ? '' : stCls(tr, s)}">${s.exact ? `${fmt(s.price)} <small style="font-size:16px">€/л</small>` : s.price != null ? `${priceTxt(tr, s)} <small style="font-size:16px">${bandWord(tr, s)}</small>` : '—'}</div>
      <div>${s.price != null ? FUEL[s.fuel] + ' · ' : ''}${s.exact ? '<span class="badge ex">официальная цена</span>' : s.price != null ? '<span class="badge ax">точной цены нет: оценка по сравнению со средней по стране и данным ANWB</span>' : '<span class="badge ax">цены нет</span>'}
        ${s.upd ? ' · ' + ago(s.upd) : ''}${s.open === false ? ' <span class="badge cl">сейчас закрыто</span>' : ''}</div>
      <div class="note" style="margin-top:6px">Источник: ${esc(SRC[s.src] || s.src)}${!s.exact ? ` · проверить цену: <a href="${exactUrl}" target="_blank" rel="noopener">${s.c === 'NL' || s.c === 'BE' ? 'карта ANWB' : 'сайт'}</a>${extra} · <a href="${gm}" target="_blank" rel="noopener">цена в Google Maps</a>` : ''}</div>
      <div class="navs">
        <a class="btn waze" href="${l.waze}">🚙 Ехать через Waze</a>
        <a class="btn gmaps" href="${l.google}">🧭 Ехать через Google Maps</a>
        ${isIOS ? `<a class="btn" href="${l.apple}">🍎 Apple Карты</a>` : ''}
        <button class="btn" id="copyAddr">📋 Скопировать адрес</button>
      </div>`;
    $('#copyAddr').onclick = async () => {
      try { await navigator.clipboard.writeText(`${s.name}, ${s.addr}`); toast('Адрес скопирован'); } catch (e) { toast(s.addr); }
    };
    openSheet($('#sheet'));
  }

  // ---------- карта ----------
  let map, layer, circle, meMarker, mapKey = '', quiet = false, moveT, areaBusy = false, area = null;
  const kmBetween = (a, b, c, d) => {
    const R = 6371, rad = (x) => (x * Math.PI) / 180;
    const h = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  function renderMap() {
    if (!window.L) { $('#map').innerHTML = '<div class="empty">Карта не загрузилась</div>'; return; }
    if (!map) {
      map = L.map('map', { zoomControl: true, attributionControl: true });
      // вид задаём сразу: без него Leaflet не умеет считать границы и падает
      map.setView([(S.center || DEFAULT).lat, (S.center || DEFAULT).lng], 11);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
      layer = L.layerGroup().addTo(map);
      MF.mapReady(map);
      map.on('moveend', () => {
        if (quiet) return;
        clearTimeout(moveT);
        moveT = setTimeout(loadArea, 700);
      });
    }
    map.invalidateSize();
    setTimeout(() => map.invalidateSize(), 50);
    if (!S.center) { map.setView([DEFAULT.lat, DEFAULT.lng], 11); return; }
    const key = `${S.center.lat},${S.center.lng},${S.r}`;
    if (key !== mapKey) {
      // к новому месту едем только когда его выбрали сами (кнопка, поиск, радиус), а не при прокрутке
      mapKey = key;
      area = null;
      S.mapData = null;
      if (circle) circle.remove();
      if (meMarker) { meMarker.remove(); meMarker = null; }
      circle = L.circle([S.center.lat, S.center.lng], { radius: S.r * 1000, color: '#1f9d55', weight: 1, fillOpacity: 0.04 }).addTo(map);
      if (S.center.gps) meMarker = L.marker([S.center.lat, S.center.lng], { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }) }).addTo(map);
      quiet = true;
      try { map.fitBounds(circle.getBounds(), { padding: [10, 10] }); }
      catch (e) { map.setView([S.center.lat, S.center.lng], 11); }
      setTimeout(() => { quiet = false; }, 400);
    }
    drawMarkers();
  }

  function drawMarkers() {
    if (!layer) return;
    layer.clearLayers();
    const all = (S.mapData || S.data || {}).stations || [];
    const tier = tiers(all);
    const cls0 = (s) => stCls(tier, s);
    const counts = { good: 0, mid: 0, bad: 0 };
    for (const s of all) { const c = s.price != null ? cls0(s) : null; if (c in counts) counts[c]++; }
    const sel = S.mapTier;
    // дешёвые рисуем последними — они сверху
    for (const s of all.slice().reverse()) {
      const c = cls0(s);
      if (sel && c !== sel) continue;
      const label = s.price != null ? (s.exact ? fmt(s.price).slice(0, 4) : priceTxt(tier, s)) : '⛽';
      const m = L.marker([s.lat, s.lng], { icon: L.divIcon({ className: '', html: `<div class="pin ${c + (s.exact ? '' : ' ax')}">${label}</div>`, iconSize: [0, 0] }) });
      m.on('click', () => openStation(s));
      m.addTo(layer);
    }
    const lg = (k, t) => `<button class="lg ${k}${sel === k ? ' on' : ''}${sel && sel !== k ? ' dim' : ''}" data-k="${k}">● ${t} ${counts[k]}</button>`;
    $('#legend').innerHTML = lg('good', 'норма') + lg('mid', 'средне') + lg('bad', 'дорого') + (areaBusy ? '<span>обновляю…</span>' : '');
    $$('#legend .lg').forEach((b) => { b.onclick = () => { S.mapTier = S.mapTier === b.dataset.k ? null : b.dataset.k; drawMarkers(); }; });
  }

  // станции для области, на которую сдвинули карту
  async function loadArea() {
    if (!map || areaBusy || !S.center) return;
    let c, ne;
    try { c = map.getCenter(); ne = map.getBounds().getNorthEast(); } catch (e) { return; }
    const r = Math.min(25, Math.max(3, Math.ceil(kmBetween(c.lat, c.lng, ne.lat, ne.lng) * 0.9)));
    if (area && kmBetween(c.lat, c.lng, area.lat, area.lng) < area.r * 0.3 && Math.abs(r - area.r) <= area.r * 0.3) return;
    areaBusy = true;
    drawMarkers();
    try {
      const j = await fetch(`/api/stations?lat=${c.lat.toFixed(5)}&lng=${c.lng.toFixed(5)}&r=${r}&fuel=e10`).then((x) => x.json());
      if (j && j.stations) { S.mapData = j; area = { lat: c.lat, lng: c.lng, r }; }
    } catch (e) { /* остаются прежние станции */ }
    areaBusy = false;
    drawMarkers();
  }

  // ---------- «Ещё» ----------
  function renderMore() {
    const el = $('#tab-more');
    const src = S.data ? Object.entries(S.data.sources || {}).map(([k, v]) => `<div class="src"><b>${esc(SRC[k] || k)}</b>: ${v.ok ? `<span class="ok">работает</span> · ${v.n} шт.` : `<span class="err">${esc(v.error)}</span>`}</div>`).join('') : '<div class="src">ещё не загружено</div>';
    el.innerHTML = `<div class="more">
      <div class="card">
        <div class="opt"><span>Навигатор по кнопке «Поехать»</span>
          <select id="navSel"><option value="ask">Спрашивать</option><option value="waze">Waze</option><option value="google">Google Maps</option>${isIOS ? '<option value="apple">Apple Карты</option>' : ''}</select></div>
        <div class="opt"><span>Оформление</span>
          <select id="themeSel"><option value="auto">Авто (день 7–19)</option><option value="day">День</option><option value="night">Ночь</option></select></div>
        <div class="opt"><span>Вкладка «Лучшая цена»</span><input type="checkbox" id="bestChk"></div>
        <div class="opt"><span>Место поиска</span><button class="btn" id="morePlace">${esc(S.center ? S.center.name : '—')}</button></div>
        <div class="opt"><span>Обновить цены</span><button class="btn" id="reload">⟳ Обновить</button></div>
      </div>
      <div class="card"><h3 style="margin-top:0">Приложение для Android</h3>
        <p class="note">Раздел «Бензин» есть в приложении «Бродячие артисты» (камеры и скорость) — с GPS и навигацией.</p>
        <a class="btn wide" href="${APK}">⬇️ Скачать приложение</a></div>
      <div class="card"><h3 style="margin-top:0">Источники сейчас</h3>${src}</div>
      <div class="card"><h3 style="margin-top:0">О данных</h3>
        <p class="note">🇫🇷 Франция — <a href="https://www.prix-carburants.gouv.fr/" target="_blank" rel="noopener">prix-carburants.gouv.fr</a>, Licence Ouverte 2.0, обновление каждые 10 мин.</p>
        <p class="note">🇩🇪 Германия — <a href="https://creativecommons.tankerkoenig.de/" target="_blank" rel="noopener">Tankerkönig</a> / MTS-K Bundeskartellamt, CC BY 4.0, в реальном времени, радиус до 25 км.</p>
        <p class="note">🇳🇱🇧🇪 Нидерланды и Бельгия — открытых цен по заправкам нет. Показываем индикативные цены: данные карты ANWB с поправкой на искажение (в Бельгии не выше официального максимума). Также официальные данные: средняя цена CBS (NL) и максимальная цена FOD Economie (BE).</p>
        <p class="note">Карта и поиск мест — © OpenStreetMap.</p></div>
    </div>`;
    const sel = $('#navSel');
    sel.value = S.nav;
    sel.onchange = () => { S.nav = sel.value; store.set('nav', S.nav); toast('Сохранено'); };
    const ts = $('#themeSel'); ts.value = S.theme;
    ts.onchange = () => { S.theme = ts.value; store.set('theme', S.theme); MF.applyTheme(); };
    const bc = $('#bestChk'); bc.checked = !!S.showBest;
    bc.onchange = () => { S.showBest = bc.checked; store.set('showBest', S.showBest); MF.syncTabs(); };
    $('#reload').onclick = load;
    $('#morePlace').onclick = openPlace;
  }

  // ---------- выбор места ----------
  function openPlace() {
    $('#placeInput').value = '';
    $('#placeResults').innerHTML = '';
    openSheet($('#placeSheet'));
    setTimeout(() => $('#placeInput').focus(), 250);
  }
  let geoT;
  function searchPlace() {
    clearTimeout(geoT);
    const q = $('#placeInput').value.trim();
    if (q.length < 2) { $('#placeResults').innerHTML = ''; return; }
    geoT = setTimeout(async () => {
      try {
        const j = await fetch('/api/geocode?q=' + encodeURIComponent(q)).then((r) => r.json());
        $('#placeResults').innerHTML = (j.results || []).map((p, i) => `<button class="row" data-i="${i}" style="grid-template-columns:1fr"><div class="ad" style="white-space:normal;color:inherit">${esc(p.name)}</div></button>`).join('') || '<div class="empty">Ничего не найдено</div>';
        $$('#placeResults [data-i]').forEach((b) => {
          b.onclick = () => {
            const p = j.results[+b.getAttribute('data-i')];
            S.place = { lat: p.lat, lng: p.lng, name: p.name.split(',')[0] };
            store.set('place', S.place);
            closeSheets();
            load();
          };
        });
      } catch (e) { $('#placeResults').innerHTML = '<div class="empty">Поиск недоступен</div>'; }
    }, 450);
  }

  // ---------- события ----------
  function segInit(id, key, after) {
    $$('#' + id + ' button').forEach((b) => {
      b.classList.toggle('on', String(S[key]) === b.dataset.v);
      b.onclick = () => {
        S[key] = key === 'r' ? +b.dataset.v : b.dataset.v;
        store.set(key, S[key]);
        $$('#' + id + ' button').forEach((x) => x.classList.toggle('on', x === b));
        after();
      };
    });
  }

  function init() {
    segInit('radiusChips', 'r', load);
    segInit('sortSeg', 'sort', renderNear);
    $$('#tabs button').forEach((b) => {
      b.onclick = () => {
        S.tab = b.dataset.t;
        $$('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
        $$('.tab').forEach((t) => t.classList.toggle('on', t.id === 'tab-' + S.tab));
        $('.controls').style.display = ['more', 'tips', 'quiz'].includes(S.tab) ? 'none' : '';
        if (S.tab === 'map') renderMap();
        if (MF.onTab) MF.onTab(S.tab);
        window.scrollTo(0, 0);
      };
    });
    MF.syncTabs();
    $('#placeBtn').onclick = openPlace;
    $('#sheetBg').onclick = closeSheets;
    $('#placeInput').oninput = searchPlace;
    $('#useGps').onclick = () => { S.place = null; store.set('place', null); closeSheets(); load(); };
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheets(); });
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    load();
  }

  Object.assign(MF, { store, esc, km, hav, navLinks, toast, openSheet, closeSheets, isIOS, renderMap: () => { if (S.tab === 'map') renderMap(); }, getCenter: () => S.center });
  init();
})();
