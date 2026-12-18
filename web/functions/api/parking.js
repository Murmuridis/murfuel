// Прокси парковок OSM: запрос к Overpass идёт с сервера, ответ кэшируется на 10 минут.
const HOSTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
export async function onRequestGet({ request }) {
  const u = new URL(request.url);
  const lat = parseFloat(u.searchParams.get('lat')), lng = parseFloat(u.searchParams.get('lng'));
  let r = parseInt(u.searchParams.get('r') || '2', 10);
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return new Response('bad', { status: 400 });
  r = Math.min(4, Math.max(1, r || 2));
  const key = new Request('https://cache.local/parking/' + lat.toFixed(3) + '/' + lng.toFixed(3) + '/' + r);
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit;
  const a = 'around:' + r * 1000 + ',' + lat.toFixed(5) + ',' + lng.toFixed(5);
  const q = '[out:json][timeout:20];(node["amenity"="parking"](' + a + ');way["amenity"="parking"](' + a + '););out center tags 150;';
  const dbg = [];
  for (const h of HOSTS) {
    try {
      const res = await fetch(h, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'MurFuel/1.0 (https://murfuel.pages.dev)', 'Accept': 'application/json' }, signal: AbortSignal.timeout(12000) });
      if (!res.ok) { dbg.push(new URL(h).host + ':' + res.status); continue; }
      const body = await res.text();
      try { if (!Array.isArray(JSON.parse(body).elements)) throw 0; } catch (e) { dbg.push(new URL(h).host + ':bad'); continue; }
      const out = new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=600' } });
      await cache.put(key, out.clone());
      return out;
    } catch (e) { dbg.push(new URL(h).host + ':' + String(e).slice(0, 60)); }
  }
  return new Response(JSON.stringify({ error: 'upstream', dbg }), { status: 502, headers: { 'Content-Type': 'application/json' } });
}
