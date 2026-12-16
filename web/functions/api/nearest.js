// GET /api/nearest?lat=51.6&lng=5.5&r=15
// Ближайшая заправка с нормальной ценой (категория «норма») — для виджета на рабочем столе.
import { collect } from './stations.js';
import { json, pickNearestGood, stationClasses } from '../_lib/sources.js';

export async function onRequestGet(ctx) {
  const u = new URL(ctx.request.url);
  const lat = parseFloat(u.searchParams.get('lat'));
  const lng = parseFloat(u.searchParams.get('lng'));
  const r = Math.min(25, Math.max(2, parseFloat(u.searchParams.get('r')) || 15));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return json({ error: 'нужны lat и lng' }, 400);
  }
  const res = await collect(ctx, lat, lng, r, 'e10');
  const hit = pickNearestGood(res.stations);
  const cls = stationClasses(res.stations);
  const counts = { good: 0, mid: 0, bad: 0 };
  for (const c of cls) if (c in counts) counts[c]++;
  const st = hit && hit.s;
  return json(
    {
      ok: true,
      r,
      counts,
      ts: res.ts,
      station: st
        ? { id: st.id, name: st.name, addr: st.addr, c: st.c, lat: st.lat, lng: st.lng, dist: st.dist, exact: st.exact, price: st.exact ? st.price : null, cls: hit.c }
        : null,
    },
    200,
    300,
  );
}
