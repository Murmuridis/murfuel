// GET /api/stations?lat=51.6&lng=5.5&r=15&fuel=95|e10|e5
// Заправки в радиусе по всем четырём странам, дешёвые сверху.
import { anwbNear, bandAnwb, calibrateAnwb, beReference, nlReference, boxHits, cached, dist, franceNear, germanyNear, json, osmNear } from '../_lib/sources.js';

const COUNTRIES = ['NL', 'BE', 'DE', 'FR'];

export async function onRequestGet(ctx) {
  const u = new URL(ctx.request.url);
  const lat = parseFloat(u.searchParams.get('lat'));
  const lng = parseFloat(u.searchParams.get('lng'));
  const r = Math.min(50, Math.max(1, parseFloat(u.searchParams.get('r')) || 10));
  const fuelQ = (u.searchParams.get('fuel') || '95').toLowerCase();
  const fuel = ['95', 'e10', 'e5'].includes(fuelQ) ? fuelQ : '95';
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return json({ error: 'нужны lat и lng' }, 400);
  }
  const res = await collect(ctx, lat, lng, r, fuel);
  return json(res, 200, 120);
}

export async function collect(ctx, lat, lng, r, fuel) {
  const key = ctx.env && ctx.env.TANKERKOENIG_KEY;
  const hit = Object.fromEntries(COUNTRIES.map((c) => [c, boxHits(lat, lng, r, c)]));
  // ключ кэша: центр с шагом ~1 км, чтобы соседние запросы не дёргали источники
  const ck = `${lat.toFixed(2)}:${lng.toFixed(2)}:${r}:${fuel}`;
  const sources = {};
  const run = async (name, ttl, fn) => {
    const t0 = Date.now();
    try {
      const v = await cached(ctx, `${name}:${ck}`, ttl, fn);
      sources[name] = { ok: true, n: v.length, ms: Date.now() - t0 };
      return v;
    } catch (e) {
      sources[name] = { ok: false, error: String(e.message || e), ms: Date.now() - t0 };
      return null;
    }
  };

  const jobs = {};
  if (hit.FR) jobs.fr = run('prix-carburants', 300, () => franceNear(lat, lng, r, fuel));
  if (hit.DE && key) jobs.de = run('tankerkoenig', 300, () => germanyNear(lat, lng, Math.min(r, 25), fuel, key));
  if (hit.DE && !key) sources.tankerkoenig = { ok: false, error: 'нет ключа TANKERKOENIG_KEY — цены Германии пока ориентировочные (ANWB)' };
  if (hit.NL || hit.BE || hit.DE) jobs.anwb = run('anwb', 300, () => anwbNear(lat, lng, r, fuel));

  const fr = (await jobs.fr) || [];
  const de = (await jobs.de) || null;
  let anwb = await jobs.anwb;
  let osm = [];
  if (anwb === null && (hit.NL || hit.BE)) {
    osm = (await run('osm', 3600, () => osmNear(lat, lng, r))) || [];
  }
  anwb = anwb || [];

  let all = [...fr, ...anwb.filter((s) => s.c === 'NL' || s.c === 'BE' || (s.c === 'DE' && !de)), ...(de || [])];
  // OSM — только для NL/BE, если ANWB недоступен
  all.push(...osm.filter((s) => s.c === 'NL' || s.c === 'BE'));

  calibrateAnwb(all);

  // Справочные цены: максимум по закону в Бельгии и средняя по стране (CBS) в Нидерландах.
  const refs = { NL: null, BE: {} };
  const hasBE = all.some((s) => s && s.c === 'BE' && !s.exact && s.price !== null);
  const hasNL = all.some((s) => s && s.c === 'NL' && !s.exact && s.price !== null);
  if (hasBE) {
    try {
      for (const f of ['e10', 'e5']) refs.BE[f] = (await cached(ctx, `ref:be:${f}`, 3 * 3600, () => beReference(f))).price;
      // В Бельгии цена по закону не может быть выше официального максимума — ограничиваем индикативную цену им.
      for (const s of all) {
        if (s && s.c === 'BE' && !s.exact && s.price !== null && refs.BE[s.fuel] && s.price > refs.BE[s.fuel]) s.price = refs.BE[s.fuel];
      }
    } catch (e) {
      sources['fod-max'] = { ok: false, error: String(e.message || e) };
    }
  }
  if (hasNL) {
    try {
      refs.NL = (await cached(ctx, 'ref:nl', 3 * 3600, () => nlReference(ctx))).price || null;
    } catch (e) {
      sources.cbs = { ok: false, error: String(e.message || e) };
    }
  }
  // типичный уровень цен в Бельгии на 0,08 € ниже максимума по закону
  const refBand = { NL: refs.NL, BE: {} };
  for (const f of Object.keys(refs.BE)) if (refs.BE[f]) refBand.BE[f] = Math.round((refs.BE[f] - 0.08) * 1000) / 1000;
  bandAnwb(all, refBand);

  const out = [];
  const seen = new Set();
  for (const s of all) {
    if (!s || s.lat === null || s.lng === null || !COUNTRIES.includes(s.c)) continue;
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    s.dist = Math.round(dist(lat, lng, s.lat, s.lng) * 10) / 10;
    if (s.dist > r + 0.05) continue;
    out.push(s);
  }
  out.sort((a, b) => {
    if (a.price === null && b.price === null) return a.dist - b.dist;
    if (a.price === null) return 1;
    if (b.price === null) return -1;
    return a.price - b.price || a.dist - b.dist;
  });
  return {
    center: { lat, lng },
    r,
    fuel,
    countries: COUNTRIES.filter((c) => hit[c]),
    sources,
    ts: new Date().toISOString(),
    stations: out,
  };
}
