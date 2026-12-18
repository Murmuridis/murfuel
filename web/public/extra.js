/* MurFuel web: темы день/ночь, моё положение, парковки, советы с источниками, тест ПДД. */
(function () {
  'use strict';
  var MF = window.MF;
  if (!MF) return;
  var S = MF.S, store = MF.store, esc = MF.esc;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  /* ---------- тема ---------- */
  function isNight() {
    if (S.theme === 'night') return true;
    if (S.theme === 'day') return false;
    var h = new Date().getHours();
    return h < 7 || h >= 19;
  }
  MF.applyTheme = function () {
    var n = isNight();
    document.documentElement.setAttribute('data-theme', n ? 'night' : 'day');
    var m = $('#themeColor');
    if (m) m.setAttribute('content', n ? '#0b1014' : '#ffffff');
  };
  MF.applyTheme();
  setInterval(function () { if (S.theme === 'auto') MF.applyTheme(); }, 60000);

  /* ---------- моё положение на карте ---------- */
  var me = null, acc = null, myPos = null, watchId = null, theMap = null;
  function updateMe(p) {
    myPos = [p.coords.latitude, p.coords.longitude];
    if (!theMap) return;
    var ll = L.latLng(myPos[0], myPos[1]);
    if (!me) {
      me = L.marker(ll, { icon: L.divIcon({ className: '', html: '<div class="me2"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), zIndexOffset: 1000 }).addTo(theMap);
      acc = L.circle(ll, { radius: p.coords.accuracy || 0, color: '#2a7bf6', weight: 1, fillOpacity: 0.12 }).addTo(theMap);
    } else {
      me.setLatLng(ll);
      acc.setLatLng(ll);
      acc.setRadius(p.coords.accuracy || 0);
    }
    acc.setStyle({ opacity: (p.coords.accuracy || 0) > 15 ? 1 : 0, fillOpacity: (p.coords.accuracy || 0) > 15 ? 0.12 : 0 });
  }
  function startWatch() {
    if (watchId != null || !navigator.geolocation) return;
    try { watchId = navigator.geolocation.watchPosition(updateMe, function () {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 }); } catch (e) { /* нет доступа */ }
  }
  function goMe() {
    if (!theMap) return;
    if (!myPos) {
      MF.toast('Определяю место…');
      if (!navigator.geolocation) { MF.toast('Геолокация недоступна'); return; }
      navigator.geolocation.getCurrentPosition(function (p) { updateMe(p); theMap.setView(myPos, Math.max(theMap.getZoom(), 15)); },
        function () { MF.toast('Не удалось определить место. Включите геолокацию и разрешите доступ.'); },
        { enableHighAccuracy: true, timeout: 15000 });
      return;
    }
    theMap.setView(myPos, Math.max(theMap.getZoom(), 15));
  }

  /* ---------- парковки ---------- */
  var parkOn = !!store.get('parking', false), parkLayer = null, parks = [], parkBusy = false, parkMoveT = null;
  var OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
  function tagOf(t, keys) { for (var i = 0; i < keys.length; i++) { var v = t[keys[i]]; if (v && String(v).trim()) return String(v).trim(); } return null; }
  async function loadParks() {
    if (!parkOn || !theMap || parkBusy) return;
    var c = theMap.getCenter(), ne = theMap.getBounds().getNorthEast();
    var r = Math.min(4, Math.max(1, Math.ceil(MF.hav(c.lat, c.lng, ne.lat, ne.lng) * 0.9)));
    if (theMap.getZoom() < 13) { MF.toast('Приблизьте карту, чтобы увидеть парковки'); return; }
    parkBusy = true; setParkBtn();
    var q = '[out:json][timeout:20];(node["amenity"="parking"](around:' + r * 1000 + ',' + c.lat.toFixed(5) + ',' + c.lng.toFixed(5) + ');way["amenity"="parking"](around:' + r * 1000 + ',' + c.lat.toFixed(5) + ',' + c.lng.toFixed(5) + '););out center tags 150;';
    var got = null;
    for (var i = 0; i < OVERPASS.length && !got; i++) {
      try {
        var ac = new AbortController(), tm = setTimeout(function () { ac.abort(); }, 7000);
        var res = await fetch(OVERPASS[i], { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ac.signal });
        clearTimeout(tm);
        if (res.ok) got = await res.json();
      } catch (e) { /* следующий сервер */ }
    }
    if (!got) {
      try {
        var pr = await fetch('/api/parking?lat=' + c.lat.toFixed(5) + '&lng=' + c.lng.toFixed(5) + '&r=' + r);
        if (pr.ok) got = await pr.json();
      } catch (e) { /* нет сети */ }
    }
    parkBusy = false;
    if (!got) { MF.toast('Парковки не загрузились'); setParkBtn(); return; }
    parks = [];
    (got.elements || []).forEach(function (e) {
      var t = e.tags || {};
      if (t.access === 'private' || t.access === 'no') return;
      var lat = e.lat != null ? e.lat : e.center && e.center.lat, lng = e.lon != null ? e.lon : e.center && e.center.lon;
      if (lat == null) return;
      parks.push({
        lat: lat, lng: lng, name: t.name || '', fee: t.fee || null, capacity: t.capacity || null, kind: t.parking || null,
        charge: tagOf(t, ['charge']), hours: tagOf(t, ['opening_hours']), maxstay: tagOf(t, ['maxstay']),
        operator: tagOf(t, ['operator']), phone: tagOf(t, ['phone', 'contact:phone']), website: tagOf(t, ['website', 'contact:website', 'url'])
      });
    });
    drawParks(); setParkBtn();
  }
  function drawParks() {
    if (!parkLayer) return;
    parkLayer.clearLayers();
    if (!parkOn) return;
    parks.forEach(function (p) {
      var m = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: '<div class="pk">P</div>', iconSize: [0, 0] }) });
      m.on('click', function () { openPark(p); });
      m.addTo(parkLayer);
    });
  }
  function setParkBtn() {
    var b = $('#parkBtn');
    b.setAttribute('aria-pressed', parkOn ? 'true' : 'false');
    b.textContent = '🅿️ Парковки' + (parkOn ? (parkBusy ? ' …' : ' ' + parks.length) : '');
  }
  var KIND = { 'multi-storey': 'Многоэтажная', underground: 'Подземная', surface: 'Наземная', street_side: 'Вдоль дороги', lane: 'Вдоль дороги' };
  function openPark(p) {
    var l = MF.navLinks(p);
    var fee = p.fee === 'yes' ? 'Платная' : p.fee === 'no' ? 'Бесплатная' : 'Оплата не указана';
    var info = [fee, KIND[p.kind] || null, p.capacity ? 'мест: ' + p.capacity : null].filter(Boolean).join(' · ');
    var row = function (ic, t) { return '<div class="note" style="margin-top:6px;font-size:14px;color:var(--ink)">' + ic + ' ' + esc(t) + '</div>'; };
    var web = p.website ? (/^https?:/i.test(p.website) ? p.website : 'https://' + p.website) : null;
    var gq = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent((p.name || 'parking') + ' ' + p.lat + ',' + p.lng);
    $('#sheet').innerHTML = '<h3>🅿️ ' + esc(p.name || 'Парковка') + '</h3><div class="note" style="font-size:14px">' + esc(info) + '</div>' +
      (p.charge ? row('💶', 'Тариф: ' + p.charge) : '') + (p.hours ? row('🕒', p.hours) : '') + (p.maxstay ? row('⏱', 'Максимум: ' + p.maxstay) : '') +
      (p.operator ? row('🏢', p.operator) : '') + (p.phone ? row('📞', p.phone) : '') +
      '<div class="note" style="margin-top:8px">Данные OpenStreetMap: условия и тарифы проверяйте на месте.</div>' +
      '<div class="navs"><a class="btn gmaps" href="' + l.google + '">🧭 Ехать</a>' +
      '<a class="btn" href="' + gq + '" target="_blank" rel="noopener">⭐ Отзывы в Google</a>' +
      (web ? '<a class="btn" href="' + esc(web) + '" target="_blank" rel="noopener">🌐 Сайт</a>' : '') + '</div>';
    MF.openSheet($('#sheet'));
  }

  MF.onMap(function (m) {
    theMap = m;
    parkLayer = L.layerGroup().addTo(m);
    startWatch();
    if (myPos) updateMe({ coords: { latitude: myPos[0], longitude: myPos[1], accuracy: acc ? acc.getRadius() : 0 } });
    m.on('moveend', function () { if (!parkOn) return; clearTimeout(parkMoveT); parkMoveT = setTimeout(loadParks, 900); });
    if (parkOn) setTimeout(loadParks, 800);
  });
  $('#meBtn').onclick = goMe;
  $('#parkBtn').onclick = function () {
    parkOn = !parkOn; store.set('parking', parkOn);
    if (parkOn) loadParks(); else { drawParks(); }
    setParkBtn();
  };
  setParkBtn();

  /* ---------- советы ---------- */
  var CATS = window.MF_TIPCATS, TIPS = window.MF_TIPS;
  var CAT_ICON = ['💡', '💶', '🛡️', '❄️', '🌍', '✨', '📰'];
  var tipsCat = 0, dailyShift = 0;
  var userTips = store.get('userTips', []);
  var sources = store.get('tipSources', []);
  var cache = store.get('tipCache', { ts: 0, items: [] });
  var errors = {}, refreshing = false;
  var SUGGESTED = [
    ['https://www.securite-routiere.gouv.fr/rss.xml', 'Sécurité Routière (FR)', 'официально, советы по безопасности, выходит редко'],
    ['https://www.gov.uk/government/organisations/driver-and-vehicle-standards-agency.atom', 'DVSA (UK)', 'официально, правила и проверки авто, на английском'],
    ['https://www.autoblog.nl/feed', 'Autoblog (NL)', 'новости авто на нидерландском, каждый день'],
    ['https://www.kolesa.ru/rss', 'КОЛЕСА.ру', 'новости и тест-драйвы на русском'],
    ['https://www.5koleso.ru/rss/', '5 колесо', 'новости и обзоры на русском']
  ];
  function normUrl(u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    try { var x = new URL(u); return x.hostname.indexOf('.') > 0 ? x.toString() : ''; } catch (e) { return ''; }
  }
  var host = function (u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
  async function refreshSources(only) {
    if (refreshing) return;
    refreshing = true; renderTips();
    var list = only ? [only] : sources.slice();
    for (var i = 0; i < list.length; i++) {
      var u = list[i];
      try {
        var j = await fetch('/api/feed?url=' + encodeURIComponent(u)).then(function (r) { return r.json(); });
        cache.items = cache.items.filter(function (t) { return t.u !== u; });
        if (j.ok && j.tips && j.tips.length) { delete errors[u]; j.tips.forEach(function (t) { cache.items.push({ t: t.t, x: t.x, l: t.l, u: u }); }); }
        else errors[u] = j.ok ? 'не нашёл на странице советов или статей' : 'не удалось загрузить';
      } catch (e) { errors[u] = 'не удалось загрузить'; }
    }
    cache.ts = Date.now(); store.set('tipCache', cache);
    refreshing = false; renderTips(); if ($('#sheet.on')) openSources();
  }
  function tipCard(t) {
    var src = t.src ? '<div class="src"><a href="' + esc(t.src) + '" target="_blank" rel="noopener">🔗 Источник: ' + esc(host(t.src)) + '</a></div>' : t.srcName ? '<div class="src note">📖 Источник: ' + esc(t.srcName) + '</div>' : '';
    var del = t.mine ? '<button class="del" data-del="' + t.idx + '" aria-label="Удалить">🗑</button>' : '';
    return '<div class="tip">' + del + '<h4>' + CAT_ICON[t.cat] + ' ' + esc(t.title) + '</h4><p>' + esc(t.text) + '</p>' + src + '</div>';
  }
  function renderTips() {
    var el = $('#tab-tips');
    var day = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 864e5);
    var d = TIPS[(day + dailyShift) % TIPS.length];
    var all = [];
    userTips.forEach(function (t, i) { all.push({ cat: t.cat, title: t.title, text: t.text, src: /^(https?:\/\/|www\.)/i.test(t.src || '') || /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t.src || '') ? normUrl(t.src) : '', srcName: t.src, mine: true, idx: i }); });
    cache.items.forEach(function (t) { all.push({ cat: 6, title: t.t, text: t.x, src: t.l }); });
    TIPS.forEach(function (t) { all.push({ cat: t[0], title: t[1], text: t[2] }); });
    var list = all.filter(function (t) { return tipsCat === 0 || t.cat === tipsCat; });
    el.innerHTML = '<div class="daily"><div class="h"><span>☀️ Совет дня</span><button id="dailyBtn" aria-label="Другой совет">🔀</button></div><h4>' + esc(d[1]) + '</h4><div>' + esc(d[2]) + '</div></div>' +
      '<div class="chips wrap">' + CATS.map(function (c, i) { return '<button data-c="' + i + '" class="' + (tipsCat === i ? 'on' : '') + '">' + esc(c) + '</button>'; }).join('') + '</div>' +
      '<div class="toolbar"><button class="lnk" id="srcBtn">📡 ' + (refreshing ? 'Обновляю…' : 'Источники (сайты)') + '</button><button class="lnk" id="addTip">＋ Свой совет</button></div>' +
      list.map(tipCard).join('') +
      '<p class="note">Встроенные советы написаны по общим сведениям и без ссылок на источники: проверяйте их. Правила и лимиты меняются — сверяйтесь с дорожными знаками и официальными сайтами.</p>';
    $('#dailyBtn').onclick = function () { dailyShift += 7; renderTips(); };
    $$('#tab-tips [data-c]').forEach(function (b) { b.onclick = function () { tipsCat = +b.dataset.c; renderTips(); }; });
    $$('#tab-tips [data-del]').forEach(function (b) { b.onclick = function () { userTips.splice(+b.dataset.del, 1); store.set('userTips', userTips); renderTips(); }; });
    $('#srcBtn').onclick = openSources;
    $('#addTip').onclick = openAddTip;
  }
  function openAddTip() {
    $('#sheet').innerHTML = '<h3>Свой совет</h3>' +
      '<label class="field">Рубрика<select id="atCat">' + CATS.slice(1, 6).map(function (c, i) { return '<option value="' + (i + 1) + '">' + esc(c) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field">Заголовок<input id="atTitle"></label><label class="field">Текст<textarea id="atText" rows="4"></textarea></label>' +
      '<label class="field">Источник (ссылка или название)<input id="atSrc" placeholder="Сайт, книга, ПДД…"></label><div class="note" id="atErr" style="color:var(--bad)"></div>' +
      '<div class="navs"><button class="btn pri" id="atOk">Добавить</button><button class="btn sec" id="atNo">Отмена</button></div>';
    MF.openSheet($('#sheet'));
    $('#atNo').onclick = MF.closeSheets;
    $('#atOk').onclick = function () {
      var t = $('#atTitle').value.trim(), x = $('#atText').value.trim();
      if (!t || !x) { $('#atErr').textContent = 'Заполните заголовок и текст'; return; }
      userTips.unshift({ cat: +$('#atCat').value, title: t, text: x, src: $('#atSrc').value.trim() });
      store.set('userTips', userTips); MF.closeSheets(); renderTips();
    };
  }
  function openSources() {
    var sug = SUGGESTED.filter(function (e) { return sources.indexOf(e[0]) < 0; });
    $('#sheet').innerHTML = '<h3>Источники советов</h3><div class="note">Вставьте адрес сайта или ленты RSS. Приложение само берёт оттуда заголовки и короткие выдержки со ссылкой на оригинал и обновляет раз в сутки.</div>' +
      '<div style="display:flex;gap:8px;margin-top:10px"><input id="srcIn" type="url" placeholder="anwb.nl/…, example.com/feed" style="flex:1;padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:16px"><button class="btn pri" id="srcAdd" style="padding:10px 14px">Добавить</button></div><div class="note" id="srcErr" style="color:var(--bad)"></div>' +
      (refreshing ? '<div class="progress"><i style="width:60%"></i></div>' : '') +
      (sug.length ? '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px"><b>Рекомендуемые</b><button class="lnk" id="srcAll">Добавить все</button></div>' +
        sug.map(function (e, i) { return '<div class="suggest"><div>' + esc(e[1]) + '<small>' + esc(e[2]) + '</small></div><button class="lnk" data-sg="' + i + '" aria-label="Добавить">＋</button></div>'; }).join('') : '') +
      sources.map(function (u, i) {
        var n = cache.items.filter(function (t) { return t.u === u; }).length;
        return '<div class="suggest"><div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(u) + '<small style="' + (errors[u] ? 'color:var(--bad)' : '') + '">' + esc(errors[u] || 'советов: ' + n) + '</small></div><button class="lnk" data-rm="' + i + '" aria-label="Убрать">🗑</button></div>';
      }).join('') +
      (sources.length ? '<button class="btn sec wide" id="srcRef" style="margin-top:10px">⟳ Обновить сейчас</button>' : '');
    MF.openSheet($('#sheet'));
    var add = function (u) { if (sources.indexOf(u) < 0) { sources.push(u); store.set('tipSources', sources); } };
    $('#srcAdd').onclick = function () {
      var u = normUrl($('#srcIn').value);
      if (!u) { $('#srcErr').textContent = 'Нужен адрес сайта'; return; }
      add(u); refreshSources(u); openSources();
    };
    var all = $('#srcAll'); if (all) all.onclick = function () { SUGGESTED.forEach(function (e) { add(e[0]); }); refreshSources(); openSources(); };
    $$('#sheet [data-sg]').forEach(function (b) { b.onclick = function () { var u = sug[+b.dataset.sg][0]; add(u); refreshSources(u); openSources(); }; });
    $$('#sheet [data-rm]').forEach(function (b) { b.onclick = function () {
      var u = sources[+b.dataset.rm]; sources.splice(+b.dataset.rm, 1); store.set('tipSources', sources);
      cache.items = cache.items.filter(function (t) { return t.u !== u; }); store.set('tipCache', cache); delete errors[u]; renderTips(); openSources(); }; });
    var rf = $('#srcRef'); if (rf) rf.onclick = function () { refreshSources(); };
  }

  /* ---------- тест ПДД ---------- */
  var QZ = window.MF_QUIZ, REG = ['Европа', 'Россия', 'Всё вместе'];
  var qz = { phase: 0, region: 2, round: [], i: 0, score: 0, opts: [], picked: null, best: store.get('quizBest', 0) };
  var shuffle = function (a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  function qzStart() {
    var pool = shuffle(QZ.filter(function (q) { return qz.region === 2 || q[0] === 0 || q[0] === qz.region + 1; }));
    qz.round = pool.slice(0, 10); qz.i = 0; qz.score = 0; qzPrep(); qz.phase = 1; renderQuiz();
  }
  function qzPrep() { qz.picked = null; qz.opts = shuffle(qz.round[qz.i][3].slice()); }
  function renderQuiz() {
    var el = $('#tab-quiz');
    if (qz.phase === 0) {
      el.innerHTML = '<h2 style="margin:10px 0 4px">Проверьте знания ПДД</h2><p>10 случайных вопросов: знаки и правила. Европа — Нидерланды, Бельгия, Германия, Франция. Всего вопросов: ' + QZ.length + '.</p>' +
        '<div class="chips wrap">' + REG.map(function (r, i) { return '<button data-r="' + i + '" class="' + (qz.region === i ? 'on' : '') + '">' + r + '</button>'; }).join('') + '</div>' +
        '<div style="margin:16px 0"><button class="btn pri wide" id="qzGo">▶ Начать тест</button></div>' +
        (qz.best ? '<p class="note">Лучший результат: ' + qz.best + ' из 10</p>' : '') +
        '<div class="row2">' + ['stop', 'yield', 'priority', 'noentry'].map(function (k) { return window.MF_sign(k, 64); }).join('') + '</div>' +
        '<p class="note">Знаки нарисованы упрощённо. Тест учебный: за точными правилами обращайтесь к официальным источникам.</p>';
      $$('#tab-quiz [data-r]').forEach(function (b) { b.onclick = function () { qz.region = +b.dataset.r; renderQuiz(); }; });
      $('#qzGo').onclick = qzStart;
    } else if (qz.phase === 1) {
      var q = qz.round[qz.i], ans = q[3][0];
      el.innerHTML = '<div class="note">Вопрос ' + (qz.i + 1) + ' из ' + qz.round.length + '</div><div class="progress"><i style="width:' + ((qz.i + (qz.picked != null ? 1 : 0)) / qz.round.length * 100) + '%"></i></div>' +
        (q[1] ? '<div class="q-sign">' + window.MF_sign(q[1], 120) + '</div>' : '') + '<h3 style="margin:8px 0">' + esc(q[2]) + '</h3>' +
        qz.opts.map(function (o, k) {
          var cls = 'q-opt';
          if (qz.picked != null) cls += o === ans ? ' ok' : k === qz.picked ? ' no' : ' dim';
          return '<button class="' + cls + '" data-k="' + k + '">' + esc(o) + '</button>';
        }).join('') +
        (qz.picked != null ? '<div class="q-why">' + (qz.opts[qz.picked] === ans ? '✅ Верно. ' : '❌ Неверно. ') + esc(q[4]) + '</div><button class="btn pri wide" id="qzNext">' + (qz.i + 1 >= qz.round.length ? 'Результат' : 'Дальше') + '</button>' : '');
      $$('#tab-quiz [data-k]').forEach(function (b) { b.onclick = function () {
        if (qz.picked != null) return;
        qz.picked = +b.dataset.k; if (qz.opts[qz.picked] === ans) qz.score++; renderQuiz(); }; });
      var nx = $('#qzNext'); if (nx) nx.onclick = function () {
        if (qz.i + 1 >= qz.round.length) { qz.best = Math.max(qz.best, qz.score); store.set('quizBest', qz.best); qz.phase = 2; }
        else { qz.i++; qzPrep(); }
        renderQuiz(); window.scrollTo(0, 0); };
    } else {
      el.innerHTML = '<div class="big-score">' + qz.score + ' из ' + qz.round.length + '</div><p style="text-align:center">' +
        (qz.score >= 9 ? 'Отлично!' : qz.score >= 7 ? 'Хорошо, есть что повторить.' : 'Стоит повторить правила.') + '</p>' +
        '<div class="navs"><button class="btn pri" id="qzAgain">Ещё раз</button><button class="btn sec" id="qzMenu">В меню</button></div>';
      $('#qzAgain').onclick = qzStart;
      $('#qzMenu').onclick = function () { qz.phase = 0; renderQuiz(); };
    }
  }

  /* ---------- вкладки ---------- */
  MF.onTab = function (t) {
    if (t === 'tips') { renderTips(); if (sources.length && Date.now() - cache.ts > 864e5) refreshSources(); }
    else if (t === 'quiz') renderQuiz();
  };
})();
