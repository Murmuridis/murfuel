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

export async function onRequestGet(ctx) {
  const out = { ts: new Date().toISOString(), hasKey: !!(ctx.env && ctx.env.TANKERKOENIG_KEY), points: {} };
  for (const [name, [lat, lng]] of Object.entries(POINTS)) {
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
  return new Response(JSON.stringify(out, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}
