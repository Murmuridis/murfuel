// GET /api/health — проверка всех источников (выводится в отчёт сборки).
import { UA, circleBox } from '../_lib/sources.js';
import { collect } from './stations.js';
import { refs } from './refs.js';

const POINTS = {
  'NL Veghel': [51.616, 5.549],
  'BE Antwerpen': [51.219, 4.402],
  'DE Aachen': [50.776, 6.084],
  'FR Lille': [50.629, 3.057],
};

// Лимит Cloudflare — 50 внешних запросов на один вызов, поэтому проверка разбита:
//   /api/health            — станции по четырём странам
//   /api/health?part=refs  — справочные цены (CBS, FOD, prix-carburants) и образец ANWB
export async function onRequestGet(ctx) {
  const part = new URL(ctx.request.url).searchParams.get('part') || 'points';
  const out = { ts: new Date().toISOString(), part, hasKey: !!(ctx.env && ctx.env.TANKERKOENIG_KEY) };
  if (part === 'points') out.points = {};
  for (const [name, [lat, lng]] of part === 'points' ? Object.entries(POINTS) : []) {
    const r = await collect({ ...ctx, waitUntil: null }, lat, lng, 5, '95');
    const priced = r.stations.filter((s) => s.price !== null);
    out.points[name] = {
      sources: r.sources,
      stations: r.stations.length,
      withPrice: priced.length,
      byCountry: r.stations.reduce((a, s) => ((a[s.c] = (a[s.c] || 0) + 1), a), {}),
      cheapest: priced.slice(0, 2).map((s) => `${s.c} ${s.name} ${s.price} ${s.fuel}${s.exact ? '' : ' ≈'}`),
    };
  }
  if (part !== 'refs') return reply(out);
  out.refs = await refs(ctx, '95');
  // образец сырого ответа ANWB — чтобы видеть названия полей
  try {
    const [s, w, n, e] = circleBox(51.616, 5.549, 3);
    const r = await fetch(`https://api.anwb.nl/routing/points-of-interest/v3/all?type-filter=FUEL_STATION&bounding-box-filter=${s},${w},${n},${e}`, { headers: { 'User-Agent': UA } });
    const j = await r.json();
    const v = (j.value || j)[0];
    out.anwbSample = v ? JSON.stringify(v).slice(0, 900) : 'пусто';
  } catch (e) {
    out.anwbSample = 'ошибка: ' + e.message;
  }
  return reply(out);
}

function reply(out) {
  return new Response(JSON.stringify(out, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}
