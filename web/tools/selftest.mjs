const store = new Map();
globalThis.caches = { default: { match: async (r) => store.get(r.url) ? new Response(store.get(r.url)) : undefined, put: async (r, res) => store.set(r.url, await res.text()) } };
const calls = [];
globalThis.fetch = async (url, init) => {
  url = String(url); calls.push(url.slice(0, 120));
  const J = (o) => new Response(JSON.stringify(o));
  if (url.includes('economie.gouv')) return J({ results: [
    { id: 59000001, adresse: '1 RUE X', ville: 'LILLE', cp: '59000', geom: { lon: 3.06, lat: 50.63 }, e10_prix: 1.759, e10_maj: '2026-12-13T08:00:00+00:00', sp95_prix: 1.829 },
    { id: 59000002, adresse: '2 RUE Y', ville: 'LILLE', cp: '59000', geom: { lon: 3.07, lat: 50.64 }, e10_prix: null, sp95_prix: 1.699, sp95_maj: '2026-12-13T08:00:00+00:00' } ] });
  if (url.includes('tankerkoenig')) return J({ ok: true, stations: [{ id: 'u1', name: 'ARAL', brand: 'ARAL', street: 'Str', houseNumber: '1', postCode: 52062, place: 'Aachen', lat: 50.77, lng: 6.08, e5: 1.799, e10: 1.739, isOpen: true }] });
  if (url.includes('anwb')) return J({ value: [
    { id: 'a1', title: 'Shell Veghel', coordinates: { latitude: 51.62, longitude: 5.55 }, address: { streetAddress: 'Weg 1', city: 'Veghel', countryCode: 'NLD' }, prices: [{ fuelType: 'EURO95', value: 1.959, priceTier: { max: 3, value: 1 } }, { fuelType: 'DIESEL', value: 1.7 }] },
    { id: 'a2', title: 'Q8', coordinates: { latitude: 51.22, longitude: 4.40 }, address: { city: 'Antwerpen' }, prices: [{ fuelType: 'EURO95', value: 1.79 }] },
    { id: 'a3', title: 'Jet DE', coordinates: { latitude: 50.776, longitude: 6.09 }, address: { city: 'Aachen' }, prices: [{ fuelType: 'EURO95', value: 1.70 }] } ] });
  if (url.includes('81567NED')) return J({ value: [{ Motorbrandstof: 'A047220', Perioden: '2026MM10', GemiddeldePompprijs_1: 1.9, PompprijsSnelwegBemandStation_2: 2.0, PompprijsNietSnelwegBemandStation_3: 1.92, PompprijsNietSnelwegOnbemandStation_4: 1.85 }, { Motorbrandstof: 'A047220', Perioden: '2026MM11', GemiddeldePompprijs_1: 1.95, PompprijsSnelwegBemandStation_2: 2.05, PompprijsNietSnelwegBemandStation_3: 1.96, PompprijsNietSnelwegOnbemandStation_4: 1.89 }, { Motorbrandstof: 'A047221', Perioden: '2026MM12', GemiddeldePompprijs_1: 9 }] });
  if (url.includes('cbs.nl')) return J({ value: [{ Perioden: '20261201', BenzineEuro95_1: 1.989 }, { Perioden: '20261208', BenzineEuro95_1: 1.975 }, { Perioden: '20261209', BenzineEuro95_1: null }] });
  if (url.includes('bestat')) return J({ facts: [{ Day: '12DEC26', 'Product group': 'Gasoline', Product: 'Euro Super 95 E10 (€/L)', 'Price excl. VAT': 1.5, 'Price difference excl. VAT': 0.01, 'Price incl. VAT': 1.851 }, { Day: '13DEC26', Product: 'Euro Super 95 E10 (€/L)', 'Price incl. VAT': 1.842 }, { Day: '13DEC26', Product: 'Euro Super 95 E5 (€/L)', 'Price incl. VAT': 1.902 }] });
  return new Response('nope', { status: 500 });
};
const st = await import('../functions/api/stations.js');
const rf = await import('../functions/api/refs.js');
const h = await import('../functions/api/health.js');
const S = await import('../functions/_lib/sources.js');
const ctx = (q, env = {}) => ({ request: new Request('https://x/api?' + q), env, waitUntil: () => {} });
let r = await (await st.onRequestGet(ctx('lat=51.0&lng=4.5&r=50&fuel=95', { TANKERKOENIG_KEY: 'k' }))).json();
console.log(r.countries, r.sources, r.stations.map(s => [s.c, s.name, s.price, s.fuel, s.exact, s.dist]));
r = await (await st.onRequestGet(ctx('lat=50.776&lng=6.084&r=10'))).json();
console.log('noKey', r.sources, r.stations.map(s => [s.c, s.name, s.price, s.src]));
console.log(JSON.stringify(await (await rf.onRequestGet(ctx('fuel=95'))).json()).slice(0, 600));
console.log('e5 BE', S.parseBestat({ facts: [{ Day: '13DEC26', Product: 'Euro Super 95 E5 (€/L)', 'Price incl. VAT': 1.902 }] }, 'e5'));
console.log(['NL Veghel',51.616,5.549],[S.guessCountry(51.616,5.549), S.guessCountry(51.22,4.40), S.guessCountry(50.776,6.09), S.guessCountry(50.63,3.06), S.guessCountry(51.44,4.93)]);
const hh = await (await h.onRequestGet(ctx('', { TANKERKOENIG_KEY: 'k' }))).json();
console.log(JSON.stringify(hh.points['DE Aachen']));
const hr = await (await h.onRequestGet(ctx('part=refs', { TANKERKOENIG_KEY: 'k' }))).json();
console.log(hr.part, String(hr.anwbSample).slice(0, 80));

// ---- проверки: при ошибке сборка падает ----
import assert from 'node:assert/strict';
const a = await (await st.onRequestGet(ctx('lat=50.776&lng=6.084&r=10', { TANKERKOENIG_KEY: 'k' }))).json();
assert.ok(a.stations.some((s) => s.c === 'DE' && s.exact && s.price === 1.739), 'DE: цена Tankerkönig');
const b = await (await st.onRequestGet(ctx('lat=50.629&lng=3.057&r=10'))).json();
assert.ok(b.stations.some((s) => s.c === 'FR' && s.exact), 'FR: станции');
assert.equal(S.guessCountry(51.616, 5.549), 'NL');
assert.equal(S.guessCountry(51.22, 4.40), 'BE');
assert.equal(S.parseBestat({ facts: [{ Day: '13DEC26', Product: 'Euro Super 95 E5 (€/L)', 'Price incl. VAT': 1.902 }] }, 'e5').p, 1.902);
assert.equal(S.pick(1.8, 1.9, '95').fuel, 'e10');
assert.equal(S.pick(null, 1.9, '95').fuel, 'e5');
assert.equal(S.pick(1.8, 1.9, 'e5').price, 1.9);
assert.equal(S.pick(0, 9, '95').price, null);
const nl = await (await st.onRequestGet(ctx('lat=51.616&lng=5.549&r=5'))).json();
const v = nl.stations.find((x) => x.id === 'ANa1');
assert.equal(v.tier, 1, 'уровень ANWB');
{
  const L = [
    { id: 'a', price: 1.9, exact: true, dist: 1 },
    { id: 'b', price: 1.7, exact: true, dist: 4 },
    { id: 'c', price: 1.75, exact: true, dist: 2 },
    { id: 'd', price: 1.95, exact: true, dist: 0.5 },
    { id: 'e', price: 1.8, exact: true, dist: 3, open: false },
    { id: 'f', price: 1.65, exact: true, dist: 9, open: false },
  ];
  const g = S.pickNearestGood(L);
  assert.equal(g && g.s.id, 'b', 'ближайшая заправка с нормальной ценой');
  assert.equal(S.pickNearestGood([{ price: null, dist: 1 }]), null, 'без цен — нет');
}
{
  const mk = (price, tier, c = 'NL', fuel = 'e10') => ({ c, price, tier, fuel, exact: false });
  const L = [mk(2.0, 1), mk(2.15, 3), mk(2.0, 3), mk(2.15, 1), mk(2.06, null), mk(2.2, null), { c: 'FR', price: 1.8, exact: true }, mk(1.65, 1, 'BE'), mk(1.78, null, 'BE')];
  S.bandAnwb(L, { NL: 2.08, BE: { e10: 1.72, e5: 1.8 } });
  assert.deepEqual(L.map((s) => s.band), [1, 3, 2, 2, 2, 3, undefined, 1, 3], 'оценка дёшево/средне/дорого');
}
assert.ok(v && !v.exact && v.priceRaw === 1.959 && v.price === 2.109 && v.markup === 0.15, 'ANWB: +0,15 € (NL) и пометка');
const be = await (await st.onRequestGet(ctx('lat=51.22&lng=4.40&r=5'))).json();
const q8 = be.stations.find((x) => x.id === 'ANa2');
assert.ok(q8 && q8.price <= 1.851 + 1e-9, 'BE: не выше официального максимума');
{
  const raw = [1.749, 1.799, 1.869, 1.877, 1.889, 1.889, 2.119, 2.349, 2.579];
  const st9 = raw.map((r, i) => ({ id: 'x' + i, c: 'NL', src: 'anwb', exact: false, fuel: 'e10', priceRaw: r, price: r + 0.15 }));
  S.calibrateAnwb(st9);
  const real = [1.97, 2.0, 2.03, 2.01, 2.02, 2.06, 2.17, 2.14, 2.34];
  const err = st9.reduce((a, s, i) => a + Math.abs(s.price - real[i]), 0) / 9;
  assert.ok(err < 0.05, 'калибровка NL: средняя ошибка ' + err);
  const few = [{ id: 'y', c: 'NL', src: 'anwb', exact: false, fuel: 'e10', priceRaw: 1.9, price: 2.05 }];
  S.calibrateAnwb(few);
  assert.equal(few[0].price, 2.05);
}
const rr = await (await rf.onRequestGet(ctx('fuel=95'))).json();
assert.equal(rr.NL.types.month, '2026-11');
assert.equal(rr.NL.types.unmanned, 1.89);
console.log('selftest: OK');
