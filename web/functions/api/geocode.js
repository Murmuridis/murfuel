// GET /api/geocode?q=Reims — поиск места (OpenStreetMap Nominatim, не чаще 1 запроса в секунду).
import { UA, cached, json } from '../_lib/sources.js';

export async function onRequestGet(ctx) {
  const q = (new URL(ctx.request.url).searchParams.get('q') || '').trim().slice(0, 120);
  if (q.length < 2) return json({ results: [] });
  try {
    const results = await cached(ctx, 'geo:' + q.toLowerCase(), 86400, async () => {
      const u = new URL('https://nominatim.openstreetmap.org/search');
      u.searchParams.set('q', q);
      u.searchParams.set('format', 'jsonv2');
      u.searchParams.set('limit', '6');
      u.searchParams.set('countrycodes', 'nl,be,de,fr,lu');
      u.searchParams.set('accept-language', 'ru,nl,en');
      const r = await fetch(u.toString(), { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (!r.ok) throw new Error('Nominatim HTTP ' + r.status);
      const j = await r.json();
      return j.map((x) => ({ name: x.display_name, lat: parseFloat(x.lat), lng: parseFloat(x.lon) }));
    });
    return json({ results }, 200, 3600);
  } catch (e) {
    return json({ results: [], error: String(e.message || e) }, 502);
  }
}
