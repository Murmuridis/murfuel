// MurFuel — источники цен на бензин 95 (NL, BE, DE, FR) в одном формате.
//
// Станция: { id, c, name, brand, addr, lat, lng, price, fuel, exact, src, upd, dist, open }
//   c      — страна (NL | BE | DE | FR)
//   price  — €/л для выбранного топлива (null — цены нет)
//   fuel   — 'e10' | 'e5' — какое именно 95-е дало эту цену
//   exact  — true: официальная цена (FR, DE); false: ориентир (ANWB ±0,10–0,25 €)
//   src    — 'prix-carburants' | 'tankerkoenig' | 'anwb' | 'osm'

export const UA = 'MurFuel/1.0 (+https://murfuel.pages.dev; family app)';

export const BOXES = {
  NL: [50.74, 3.30, 53.60, 7.25],
  BE: [49.48, 2.53, 51.52, 6.42],
  DE: [47.26, 5.85, 55.10, 15.05],
  FR: [41.30, -5.20, 51.10, 9.60],
};

// Грубые контуры NL и BE — только чтобы понять страну станции, если источник её не дал.
const NL_POLY = [[51.37,3.36],[51.27,3.80],[51.21,4.38],[51.44,4.55],[51.42,4.85],[51.50,5.05],[51.25,5.24],[51.21,5.55],[51.16,5.85],[50.76,5.65],[50.75,6.02],[50.98,5.90],[51.05,6.17],[51.25,6.07],[51.40,6.23],[51.65,6.02],[51.85,6.40],[51.82,6.83],[52.04,6.69],[52.22,7.06],[52.45,7.07],[52.64,6.71],[52.86,7.09],[53.25,7.21],[53.55,6.90],[53.50,5.00],[53.20,4.70],[52.50,4.50],[52.00,4.05],[51.60,3.60]];
const BE_POLY = [[51.09,2.54],[51.37,3.36],[51.27,3.80],[51.21,4.38],[51.44,4.55],[51.42,4.85],[51.50,5.05],[51.25,5.24],[51.21,5.55],[51.16,5.85],[50.76,5.65],[50.75,6.02],[50.64,6.27],[50.33,6.40],[50.13,6.14],[49.85,5.75],[49.55,5.82],[49.50,5.47],[49.79,4.87],[49.97,4.68],[50.17,4.18],[50.35,4.05],[50.63,3.29],[50.80,2.88],[50.72,2.60]];

function inPoly(lat, lng, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i], [yj, xj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}

export function guessCountry(lat, lng) {
  if (inPoly(lat, lng, NL_POLY)) return 'NL';
  if (inPoly(lat, lng, BE_POLY)) return 'BE';
  if (lng >= 5.85 && lat >= 47.26) return 'DE';
  if (lat < 51.1 && lng < 8.3) return 'FR';
  return null;
}

const CC = { NL: 'NL', NLD: 'NL', NEDERLAND: 'NL', NETHERLANDS: 'NL', BE: 'BE', BEL: 'BE', BELGIE: 'BE', 'BELGIË': 'BE', BELGIUM: 'BE', DE: 'DE', DEU: 'DE', DUITSLAND: 'DE', GERMANY: 'DE', DEUTSCHLAND: 'DE', FR: 'FR', FRA: 'FR', FRANKRIJK: 'FR', FRANCE: 'FR', LU: 'LU', LUX: 'LU' };
export function normCountry(v) {
  if (!v) return null;
  return CC[String(v).trim().toUpperCase()] || null;
}

export function dist(lat1, lng1, lat2, lng2) {
  const R = 6371, toR = Math.PI / 180;
  const dLat = (lat2 - lat1) * toR, dLng = (lng2 - lng1) * toR;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toR) * Math.cos(lat2 * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function circleBox(lat, lng, rKm) {
  const dLat = rKm / 111.0;
  const dLng = rKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  return [lat - dLat, lng - dLng, lat + dLat, lng + dLng];
}

export function boxHits(lat, lng, rKm, country) {
  const [s, w, n, e] = circleBox(lat, lng, rKm);
  const [bs, bw, bn, be] = BOXES[country];
  return !(n < bs || s > bn || e < bw || w > be);
}

function num(v) {
  if (v === null || v === undefined || v === '' || v === false) return null;
  const x = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(x) ? x : null;
}

// Цена выглядит как настоящая цена 95-го в €/л?
export function sanePrice(p) {
  return p !== null && p > 0.8 && p < 4.0;
}

// Выбор цены по режиму: '95' — дешёвая из E10/E5, 'e10', 'e5'.
export function pick(e10, e5, fuel) {
  e10 = sanePrice(e10) ? e10 : null;
  e5 = sanePrice(e5) ? e5 : null;
  if (fuel === 'e10') return e10 !== null ? { price: e10, fuel: 'e10' } : { price: null, fuel: 'e10' };
  if (fuel === 'e5') return e5 !== null ? { price: e5, fuel: 'e5' } : { price: null, fuel: 'e5' };
  if (e10 !== null && (e5 === null || e10 <= e5)) return { price: e10, fuel: 'e10' };
  if (e5 !== null) return { price: e5, fuel: 'e5' };
  return { price: null, fuel: 'e10' };
}

async function getJson(url, init = {}, ms = 12000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, {
      ...init,
      signal: ctl.signal,
      headers: { 'User-Agent': UA, Accept: 'application/json', ...(init.headers || {}) },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const txt = await r.text();
    try {
      return JSON.parse(txt);
    } catch {
      throw new Error('не JSON: ' + txt.slice(0, 80));
    }
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('таймаут');
    throw e;
  } finally {
    clearTimeout(t);
  }
}

// ---------- Франция: prix-carburants (Etalab, Licence Ouverte 2.0) ----------

const FR_API = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records';
const FR_SELECT = 'id,adresse,ville,cp,geom,sp95_prix,sp95_maj,e10_prix,e10_maj';

function frStation(rec, fuel) {
  const g = rec.geom || {};
  const lat = num(g.lat), lng = num(g.lon);
  if (lat === null || lng === null) return null;
  const p = pick(num(rec.e10_prix), num(rec.sp95_prix), fuel);
  const upd = p.fuel === 'e5' ? rec.sp95_maj : rec.e10_maj;
  const ville = rec.ville ? String(rec.ville) : '';
  return {
    id: 'FR' + rec.id,
    c: 'FR',
    name: ville ? 'Station ' + titleCase(ville) : 'Station-service',
    brand: '',
    addr: [rec.adresse, [rec.cp, ville && titleCase(ville)].filter(Boolean).join(' ')].filter(Boolean).join(', '),
    lat, lng,
    price: p.price,
    fuel: p.fuel,
    exact: true,
    src: 'prix-carburants',
    upd: upd || null,
    open: null,
  };
}

function titleCase(s) {
  return String(s).toLowerCase().replace(/(^|[\s\-'])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase());
}

function isoDaysAgo(d) {
  return new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
}

export async function franceNear(lat, lng, rKm, fuel) {
  const geo = `within_distance(geom, geom'POINT(${lng.toFixed(5)} ${lat.toFixed(5)})', ${Math.round(rKm)}km)`;
  const fresh = isoDaysAgo(4);
  const q = (field, majField) => {
    const u = new URL(FR_API);
    u.searchParams.set('select', FR_SELECT);
    u.searchParams.set('where', `${geo} and ${field} is not null and ${majField} >= date'${fresh}'`);
    u.searchParams.set('order_by', `${field} asc`);
    u.searchParams.set('limit', '100');
    return getJson(u.toString()).then((j) => j.results || []);
  };
  const wantE10 = fuel !== 'e5', wantE5 = fuel !== 'e10';
  const [a, b] = await Promise.all([
    wantE10 ? q('e10_prix', 'e10_maj') : Promise.resolve([]),
    wantE5 ? q('sp95_prix', 'sp95_maj') : Promise.resolve([]),
  ]);
  const seen = new Map();
  for (const rec of [...a, ...b]) {
    const s = frStation(rec, fuel);
    if (s) seen.set(s.id, s);
  }
  return [...seen.values()];
}

// Самые дешёвые станции всей Франции (свежие цены за 2 дня).
export async function franceCheapest(fuel, n = 5) {
  const field = fuel === 'e5' ? 'sp95_prix' : 'e10_prix';
  const maj = fuel === 'e5' ? 'sp95_maj' : 'e10_maj';
  const u = new URL(FR_API);
  u.searchParams.set('select', FR_SELECT);
  u.searchParams.set('where', `${field} > 0.8 and ${maj} >= date'${isoDaysAgo(2)}'`);
  u.searchParams.set('order_by', `${field} asc`);
  u.searchParams.set('limit', String(n));
  const j = await getJson(u.toString());
  return (j.results || []).map((r) => frStation(r, fuel === 'e5' ? 'e5' : 'e10')).filter(Boolean);
}

// ---------- Германия: Tankerkönig / MTS-K (CC BY 4.0) ----------

export async function germanyNear(lat, lng, rKm, fuel, key) {
  if (!key) throw new Error('нет ключа TANKERKOENIG_KEY');
  const u = new URL('https://creativecommons.tankerkoenig.de/json/list.php');
  u.searchParams.set('lat', lat.toFixed(5));
  u.searchParams.set('lng', lng.toFixed(5));
  u.searchParams.set('rad', String(Math.min(25, Math.max(1, Math.round(rKm)))));
  u.searchParams.set('type', 'all');
  u.searchParams.set('apikey', key);
  const j = await getJson(u.toString());
  if (!j.ok) throw new Error(j.message || 'Tankerkönig: ошибка');
  return (j.stations || []).map((s) => {
    const p = pick(num(s.e10), num(s.e5), fuel);
    const street = [s.street, s.houseNumber].filter(Boolean).join(' ').trim();
    return {
      id: 'DE' + s.id,
      c: 'DE',
      name: (s.name || s.brand || 'Tankstelle').trim(),
      brand: (s.brand || '').trim(),
      addr: [street, [s.postCode ? String(s.postCode).padStart(5, '0') : '', s.place].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      lat: num(s.lat), lng: num(s.lng),
      price: s.isOpen === false ? null : p.price,
      fuel: p.fuel,
      exact: true,
      src: 'tankerkoenig',
      upd: null,
      open: typeof s.isOpen === 'boolean' ? s.isOpen : null,
    };
  });
}

// ---------- NL / BE (и DE без ключа): открытая лента карты ANWB ----------
// ANWB для сторонних запросов сдвигает цены на ±0,10–0,25 €; мы это не обходим,
// а честно помечаем такие цены как ориентир (exact: false).

function anwbFuel(t) {
  const s = String(t || '').toUpperCase().replace(/[\s\-]/g, '_');
  if (/98|PLUS|100|DIESEL|LPG|GAS|CNG|HVO|ADBLUE|E85|ELEC/.test(s)) return null;
  if (/E5\b|E5_|_E5$|SUPER95E5|SUPER_95_E5/.test(s) && !/E10/.test(s)) return 'e5';
  if (/95|E10|EURO/.test(s)) return 'e10';
  return null;
}

function first(...vals) {
  for (const v of vals) if (v !== undefined && v !== null && v !== '') return v;
  return null;
}

// ANWB сдвигает цены для сторонних запросов, поэтому к цене ANWB добавляется поправка —
// это индикативная оценка, а не настоящая цена. Поправка подобрана по сверке с картами
// ANWB (NL, Veghel/Eindhoven/Den Bosch) и Google Maps/Petromap (BE, Антверпен), дек. 2026:
// BE: реальная средняя ~1,72–1,73 против сырой медианы ANWB 1,659 → +0,07.
export const ANWB_MARKUPS = { NL: 0.15, BE: 0.07 };
export const ANWB_MARKUP_DEFAULT = 0.15;
export const anwbMarkup = (c) => ANWB_MARKUPS[c] ?? ANWB_MARKUP_DEFAULT;

// Сверка с картой ANWB (Veghel, 9 станций) показала: ANWB растягивает разброс цен ~в 2,5 раза.
// Реальная цена ≈ медиана + сдвиг + K·(сырая − медиана); K≈0,4, ошибка 0,025 € вместо 0,115 € при плоской надбавке.
// Сдвиг: NL +0,14, BE +0,06 (Антверпен: реальная средняя 1,72 при сырой медиане 1,659).
export const ANWB_SPREAD_K = 0.4;
export const ANWB_SHIFTS = { NL: 0.14, BE: 0.06 };
export const ANWB_MIN_STATIONS = 6;

function median(a) {
  const x = [...a].sort((p, q) => p - q);
  const m = x.length >> 1;
  return x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2;
}

/** Пересчитывает индикативные цены ANWB по странам: медиана + сдвиг + K·отклонение. Меняет станции на месте. */
export function calibrateAnwb(stations) {
  for (const c of Object.keys(ANWB_SHIFTS)) {
    const grp = stations.filter((s) => s && s.c === c && s.src === 'anwb' && !s.exact && s.priceRaw !== null && s.priceRaw !== undefined);
    // медиана считается отдельно по виду топлива
    for (const f of ['e10', 'e5']) {
      const g = grp.filter((s) => s.fuel === f);
      if (g.length < ANWB_MIN_STATIONS) continue;
      const med = median(g.map((s) => s.priceRaw));
      for (const s of g) {
        s.price = Math.round((med + ANWB_SHIFTS[c] + ANWB_SPREAD_K * (s.priceRaw - med)) * 1000) / 1000;
        s.markup = Math.round((s.price - s.priceRaw) * 1000) / 1000;
        s.calib = 'spread';
      }
    }
  }
}

/**
 * Оценка «дёшево / средне / дорого» для неточных цен (ANWB, NL и BE) — вместо цифры.
 * Сопоставляем скорректированную цену со средней по стране (CBS в NL, максимум по закону минус 0,08 € в BE)
 * и с уровнем самого ANWB (1–3), в котором уже учтена история цен по станции.
 * refs: { NL: число, BE: { e10: число, e5: число } }. Ставит s.band = 1 | 2 | 3 (или null).
 */
export function bandAnwb(stations, refs) {
  for (const s of stations) {
    if (!s || s.exact || s.price === null || s.price === undefined) continue;
    const R = s.c === 'NL' ? refs.NL : s.c === 'BE' ? refs.BE && refs.BE[s.fuel] : null;
    const t = s.tier >= 1 && s.tier <= 3 ? s.tier : null;
    if (!R) { s.band = t; continue; }
    const d = s.price - R;
    const base = d <= -0.04 ? 1 : d >= 0.05 ? 3 : 2;
    let b = base;
    if (t) {
      if (Math.abs(base - t) === 2) b = 2; // источники спорят — честно «средне»
      else if (base === 2) b = t === 1 && d <= 0 ? 1 : t === 3 && d >= 0 ? 3 : 2;
    }
    s.band = b;
  }
}

/** Категория станции: good | mid | bad | none. Неточные — по band/tier, остальные — по трети цен среди всех станций. */
export function stationClasses(stations) {
  const ps = stations.filter((s) => s.price !== null && s.price !== undefined).map((s) => s.price).sort((a, b) => a - b);
  const q = (f) => ps[Math.min(ps.length - 1, Math.floor(f * ps.length))];
  const a = ps.length ? q(0.33) : 0;
  const b = ps.length ? q(0.66) : 0;
  const MAP = { 1: 'good', 2: 'mid', 3: 'bad' };
  return stations.map((s) => {
    if (s.price === null || s.price === undefined) return 'none';
    if (!s.exact && (MAP[s.band] || MAP[s.tier])) return MAP[s.band] || MAP[s.tier];
    return s.price <= a ? 'good' : s.price <= b ? 'mid' : 'bad';
  });
}

/** Ближайшая станция с нормальной ценой (категория good); станции отсортированы произвольно. */
export function pickNearestGood(stations) {
  const cls = stationClasses(stations);
  let best = null;
  stations.forEach((s, i) => {
    if (cls[i] === 'good' && s.open !== false && (best === null || s.dist < best.s.dist)) best = { s, c: cls[i] };
  });
  return best;
}

export function parseAnwb(j, fuel) {
  const list = Array.isArray(j) ? j : j.value || j.data || j.items || j.pois || [];
  const out = [];
  for (const s of list) {
    const co = s.coordinates || s.location || s.position || s.geometry || {};
    const lat = num(first(co.latitude, co.lat, Array.isArray(co.coordinates) ? co.coordinates[1] : null, s.latitude, s.lat));
    const lng = num(first(co.longitude, co.lng, co.lon, Array.isArray(co.coordinates) ? co.coordinates[0] : null, s.longitude, s.lng, s.lon));
    if (lat === null || lng === null) continue;
    const ad = s.address || {};
    let e10 = null, e5 = null, t10 = null, t5 = null;
    for (const p of s.prices || s.fuelPrices || []) {
      const f = anwbFuel(first(p.fuelType, p.type, p.name));
      const v = num(first(p.value, p.price, p.amount));
      if (!f || !sanePrice(v)) continue;
      const tv = p.priceTier && num(p.priceTier.value);
      const tm = p.priceTier && num(p.priceTier.max);
      const tier = tv && tm && tv >= 1 && tv <= tm ? Math.min(3, Math.max(1, Math.round(((tv - 1) / Math.max(1, tm - 1)) * 2) + 1)) : null;
      if (f === 'e10') {
        if (e10 === null || v < e10) t10 = tier;
        e10 = e10 === null ? v : Math.min(e10, v);
      } else {
        if (e5 === null || v < e5) t5 = tier;
        e5 = e5 === null ? v : Math.min(e5, v);
      }
    }
    const p = pick(e10, e5, fuel);
    const country = normCountry(first(ad.countryCode, ad.country, ad.countryIso, s.countryCode, s.country)) || guessCountry(lat, lng);
    const city = first(ad.city, ad.place, ad.locality, '');
    const street = first(ad.streetAddress, ad.street && [ad.street, ad.houseNumber].filter(Boolean).join(' '), ad.line1, '');
    out.push({
      id: 'AN' + first(s.id, `${lat.toFixed(5)},${lng.toFixed(5)}`),
      c: country,
      name: String(first(s.title, s.name, s.brand, 'Tankstation')).trim(),
      brand: String(first(s.brand, s.brandName, s.title, '')).trim(),
      addr: [street, [first(ad.postalCode, ad.postcode, ''), city].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      lat, lng,
      price: p.price === null ? null : Math.round((p.price + anwbMarkup(country)) * 1000) / 1000,
      priceRaw: p.price,
      tier: p.price === null ? null : p.fuel === 'e10' ? t10 : t5,
      markup: anwbMarkup(country),
      fuel: p.fuel,
      exact: false,
      src: 'anwb',
      upd: first(s.lastUpdated, s.updatedAt, s.pricesUpdatedAt, null),
      open: null,
    });
  }
  return out;
}

export async function anwbNear(lat, lng, rKm, fuel) {
  const [s, w, n, e] = circleBox(lat, lng, rKm);
  const f = (x) => x.toFixed(5);
  const url = `https://api.anwb.nl/routing/points-of-interest/v3/all?type-filter=FUEL_STATION&bounding-box-filter=${f(s)},${f(w)},${f(n)},${f(e)}`;
  const j = await getJson(url);
  return parseAnwb(j, fuel);
}

// ---------- Запасной вариант: заправки из OpenStreetMap без цен ----------

export async function osmNear(lat, lng, rKm) {
  const r = Math.min(25000, Math.round(rKm * 1000));
  const q = `[out:json][timeout:20];nwr["amenity"="fuel"](around:${r},${lat.toFixed(5)},${lng.toFixed(5)});out center 300;`;
  const j = await getJson('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: 'data=' + encodeURIComponent(q),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  }, 20000);
  return (j.elements || []).map((el) => {
    const t = el.tags || {};
    const la = num(first(el.lat, el.center && el.center.lat)), ln = num(first(el.lon, el.center && el.center.lon));
    if (la === null || ln === null) return null;
    return {
      id: 'OSM' + el.type[0] + el.id,
      c: guessCountry(la, ln),
      name: first(t.name, t.brand, t.operator, 'Tankstation'),
      brand: first(t.brand, t.operator, ''),
      addr: [[t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '), [t['addr:postcode'], t['addr:city']].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      lat: la, lng: ln,
      price: null, fuel: 'e10', exact: false, src: 'osm', upd: null, open: null,
    };
  }).filter(Boolean);
}

// ---------- Официальные ориентиры по странам ----------

// NL: CBS, средняя цена Euro95 за день (публикуется раз в неделю).

// CBS блокирует запросы с Cloudflare (HTTP 406), поэтому при деплое данные кладутся в /data/cbs.json.
async function cbsStatic(ctx, key) {
  const url = new URL('/data/cbs.json', ctx.request.url);
  const r = await fetch(url.toString(), { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error('cbs.json: HTTP ' + r.status);
  const j = await r.json();
  if (!j[key] || !j[key].length) throw new Error('cbs.json: нет ' + key);
  return j[key];
}

export async function nlReference(ctx) {
  const y = new Date().getUTCFullYear();
  const base = 'https://opendata.cbs.nl/ODataApi/odata/80416ned/TypedDataSet';
  const BROWSER = { 'User-Agent': 'Mozilla/5.0 (compatible; MurFuel/1.0)', Accept: 'application/json;odata=minimalmetadata, */*;q=0.5' };
  // CBS иногда отвечает 406 на часть вариантов запроса — пробуем по очереди.
  const variants = (yr) => [
    [`${base}?$format=json&$filter=substringof('${yr}',Perioden)&$select=Perioden,BenzineEuro95_1`, BROWSER],
    [`${base}?$filter=substringof('${yr}',Perioden)`, { 'User-Agent': BROWSER['User-Agent'] }],
    [`${base}?$format=json&$filter=Perioden ge '${yr}0101'`.replace(/ /g, '%20'), BROWSER],
    [base, { 'User-Agent': BROWSER['User-Agent'] }],
  ];
  let lastErr = null;
  const fetchYear = async (yr) => {
    for (const [u, h] of variants(yr)) {
      try {
        const j = await getJson(u, { headers: h });
        return j.value || [];
      } catch (e) {
        lastErr = e;
      }
    }
    return null;
  };
  let rows = ctx ? await cbsStatic(ctx, 'daily').catch(() => null) : null;
  if (!rows) rows = await fetchYear(y);
  if (!rows || !rows.some((r) => num(r.BenzineEuro95_1) !== null)) rows = await fetchYear(y - 1);
  if (!rows) throw new Error('CBS: ' + (lastErr ? lastErr.message : 'нет ответа'));
  let best = null;
  for (const r of rows) {
    if (!String(r.Perioden || '').startsWith(String(y)) && !String(r.Perioden || '').startsWith(String(y - 1))) continue;
    const p = num(r.BenzineEuro95_1);
    const d = String(r.Perioden || '').replace(/\D/g, '');
    if (p === null || d.length < 8) continue;
    if (!best || d > best.d) best = { d, p };
  }
  if (!best) throw new Error('CBS: нет данных');
  return {
    price: best.p,
    date: `${best.d.slice(0, 4)}-${best.d.slice(4, 6)}-${best.d.slice(6, 8)}`,
    kind: 'avg',
    label: 'Средняя цена Euro95 по стране (CBS)',
    url: 'https://opendata.cbs.nl/statline/#/CBS/nl/dataset/80416ned/table',
  };
}

// NL: CBS 81567NED — средняя цена Euro95 за месяц по типу станции (автобан / обычная с персоналом / автомат).
export async function nlByType(ctx) {
  const base = 'https://opendata.cbs.nl/ODataApi/OData/81567NED/TypedDataSet';
  const h = { 'User-Agent': 'Mozilla/5.0 (compatible; MurFuel/1.0)' };
  let j;
  const st = ctx ? await cbsStatic(ctx, 'monthly').catch(() => null) : null;
  if (st) j = { value: st };
  else {
    try {
      j = await getJson(base, { headers: h });
    } catch (e) {
      j = await getJson(base + '?$format=json', { headers: { ...h, Accept: 'application/json' } });
    }
  }
  let best = null;
  for (const r of j.value || []) {
    if (r.Motorbrandstof !== 'A047220') continue; // Benzine Euro95
    const m = String(r.Perioden || '').match(/^(\d{4})MM(\d{2})$/);
    if (!m) continue;
    const d = m[1] + m[2];
    if (!best || d > best.d) best = { d, r };
  }
  if (!best) throw new Error('CBS 81567: нет данных');
  const r = best.r;
  return {
    month: `${best.d.slice(0, 4)}-${best.d.slice(4, 6)}`,
    avg: num(r.GemiddeldePompprijs_1),
    highway: num(r.PompprijsSnelwegBemandStation_2),
    manned: num(r.PompprijsNietSnelwegBemandStation_3),
    unmanned: num(r.PompprijsNietSnelwegOnbemandStation_4),
    url: 'https://opendata.cbs.nl/statline/#/CBS/nl/dataset/81567NED/table',
  };
}

// BE: официальная максимальная цена 95 E10 (FOD Economie через Statbel be.STAT).
const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, MEI: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, OKT: 10, NOV: 11, DEC: 12 };
function beDay(v) {
  const m = String(v || '').trim().toUpperCase().match(/^(\d{1,2})([A-Z]{3})(\d{2})$/);
  if (!m || !MON[m[2]]) return null;
  return `20${m[3]}-${String(MON[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

export function parseBestat(j, fuel) {
  const facts = Array.isArray(j) ? j : j.facts || j.data || [];
  const wantE5 = fuel === 'e5';
  let best = null;
  for (const f of facts) {
    const keys = Object.keys(f);
    const prodKey = keys.find((k) => /^(product|produit)$/i.test(k.trim()));
    const prod = String(prodKey ? f[prodKey] : '').toUpperCase();
    if (!/95/.test(prod) || /98/.test(prod)) continue;
    const isE5 = /E5\b|E5 /.test(prod) && !/E10/.test(prod);
    if (wantE5 !== isE5) continue;
    const pk = keys.find((k) => /incl/i.test(k) && !/(wijziging|difference|variation)/i.test(k));
    const p = num(pk ? f[pk] : null);
    if (!sanePrice(p)) continue;
    const dk = keys.find((k) => /^(day|dag|jour|datum|date)$/i.test(k.trim()));
    const d = beDay(dk ? f[dk] : '') || '';
    if (!best || d > best.d) best = { d, p };
  }
  return best;
}

export async function beReference(fuel) {
  const views = ['c42c9c16-9330-437b-9608-13781b795ec1', '665e2960-bf86-4d64-b4a8-90f2d30ea892', '772cef7e-f9c5-4f88-b7bd-6b514bed4800'];
  let last = null, err = null;
  for (const v of views) {
    try {
      const j = await getJson(`https://bestat.statbel.fgov.be/bestat/api/views/${v}/result/JSON`);
      const b = parseBestat(j, fuel === 'e5' ? 'e5' : 'e10');
      if (b && (!last || b.d > last.d)) last = b;
    } catch (e) {
      err = e;
    }
  }
  if (!last) throw err || new Error('Statbel: нет данных');
  return {
    price: last.p,
    date: last.d || null,
    kind: 'max',
    label: fuel === 'e5' ? 'Официальная максимальная цена 95 E5' : 'Официальная максимальная цена 95 E10',
    url: 'https://economie.fgov.be/nl/themas/energie/energieprijzen/maximumprijzen/officieel-tarief-van-de',
  };
}

// ---------- Кэш Cloudflare ----------

export async function cached(ctx, key, ttlSec, fn) {
  const cache = caches.default;
  const req = new Request('https://murfuel.cache/' + encodeURIComponent(key));
  const hit = await cache.match(req);
  if (hit) return hit.json();
  const val = await fn();
  const res = new Response(JSON.stringify(val), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${ttlSec}` },
  });
  const p = cache.put(req, res);
  if (ctx && ctx.waitUntil) ctx.waitUntil(p);
  else await p;
  return val;
}

export function json(obj, status = 200, maxAge = 0) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
    },
  });
}
