// GET /api/parking-rating?lat=51.6&lng=5.5&name=Parking+X
// Рейтинг и число отзывов парковки из Google Places API (New).
// Ключ хранится как секрет Cloudflare Pages: GOOGLE_PLACES_KEY (в приложении ключа нет).
import { json } from '../_lib/sources.js';

export async function onRequestGet(ctx) {
  const u = new URL(ctx.request.url);
  const lat = parseFloat(u.searchParams.get('lat'));
  const lng = parseFloat(u.searchParams.get('lng'));
  const name = (u.searchParams.get('name') || '').slice(0, 80).trim();
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return json({ ok: false, error: 'нужны lat и lng' }, 400);
  }
  const key = ctx.env && ctx.env.GOOGLE_PLACES_KEY;
  if (!key) return json({ ok: false, error: 'no_key' }, 200, 60);

  // кэш на 7 дней: ключ — округлённые координаты + имя
  const ck = new Request(
    `https://cache.local/pr/${lat.toFixed(4)},${lng.toFixed(4)}/${encodeURIComponent(name.toLowerCase())}`,
  );
  const cache = caches.default;
  const hit = await cache.match(ck);
  if (hit) return hit;

  const mask = 'places.id,places.displayName,places.rating,places.userRatingCount,places.googleMapsUri,places.location';
  const body = name
    ? { textQuery: name, locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 80 } }, maxResultCount: 3 }
    : {
        includedTypes: ['parking'],
        maxResultCount: 3,
        rankPreference: 'DISTANCE',
        locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: 60 } },
      };
  const url = name
    ? 'https://places.googleapis.com/v1/places:searchText'
    : 'https://places.googleapis.com/v1/places:searchNearby';

  let data;
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': mask },
      body: JSON.stringify(body),
    });
    if (!r.ok) return json({ ok: false, error: 'google_' + r.status }, 200, 60);
    data = await r.json();
  } catch (e) {
    return json({ ok: false, error: 'network' }, 200, 60);
  }

  // ближайший результат не дальше ~120 м
  const rad = Math.PI / 180;
  const dist = (p) => {
    const dLat = (p.location.latitude - lat) * rad;
    const dLng = (p.location.longitude - lng) * rad * Math.cos(lat * rad);
    return Math.sqrt(dLat * dLat + dLng * dLng) * 6371000;
  };
  const best = (data.places || [])
    .filter((p) => p.location && dist(p) <= 120)
    .sort((a, b) => dist(a) - dist(b))[0];

  const out = best
    ? {
        ok: true,
        found: true,
        name: best.displayName && best.displayName.text,
        rating: typeof best.rating === 'number' ? best.rating : null,
        count: best.userRatingCount || 0,
        url: best.googleMapsUri || null,
      }
    : { ok: true, found: false };
  const res = json(out, 200, 604800);
  ctx.waitUntil(cache.put(ck, res.clone()));
  return res;
}
