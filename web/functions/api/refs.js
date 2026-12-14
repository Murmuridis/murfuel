// GET /api/refs?fuel=95|e10|e5 — официальные ориентиры по странам.
import { beReference, cached, franceCheapest, json, nlByType, nlReference } from '../_lib/sources.js';

export async function onRequestGet(ctx) {
  const u = new URL(ctx.request.url);
  const f = (u.searchParams.get('fuel') || '95').toLowerCase();
  const fuel = ['95', 'e10', 'e5'].includes(f) ? f : '95';
  return json(await refs(ctx, fuel), 200, 1800);
}

export async function refs(ctx, fuel) {
  const safe = async (fn) => {
    try {
      return await fn();
    } catch (e) {
      return { error: String(e.message || e) };
    }
  };
  const [NL, NLT, BE, FR] = await Promise.all([
    safe(() => cached(ctx, 'ref:nl', 3 * 3600, () => nlReference(ctx))),
    safe(() => cached(ctx, 'ref:nlt', 6 * 3600, () => nlByType(ctx))),
    safe(() => cached(ctx, `ref:be:${fuel}`, 3 * 3600, () => beReference(fuel))),
    safe(() => cached(ctx, `ref:fr:${fuel}`, 900, async () => ({ cheapest: await franceCheapest(fuel, 5) }))),
  ]);
  return {
    fuel,
    ts: new Date().toISOString(),
    NL: NLT && !NLT.error ? { ...(NL && !NL.error ? NL : {}), types: NLT, error: NL && NL.error && !(NLT && !NLT.error) ? NL.error : undefined } : NL,
    BE,
    FR,
    DE: { note: 'В Германии цены меняются много раз в день — смотрите вкладку «Рядом».', url: 'https://www.adac.de/verkehr/tanken-kraftstoff-antrieb/kraftstoffpreise/' },
  };
}
