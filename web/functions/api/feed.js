// GET /api/feed?url=https://site/feed.xml
// Забирает ленту RSS/Atom (или страницу со статьями) и отдаёт заголовки, короткие выдержки и ссылки на оригинал.
// Нужен, потому что браузер не может читать чужие сайты напрямую (CORS).
import { json } from '../_lib/sources.js';

const UA = 'Mozilla/5.0 (compatible; MurFuel-Tips/1.0)';

function okHost(u) {
  let x;
  try { x = new URL(u); } catch (e) { return false; }
  if (x.protocol !== 'https:' && x.protocol !== 'http:') return false;
  const h = x.hostname.toLowerCase();
  if (!h.includes('.') || h.includes(':') || h.startsWith('[')) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return false;
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.localhost')) return false;
  return true;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
function dec(s) {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(n); } catch (x) { return ''; }
    }
    return ENT[e.toLowerCase()] != null ? ENT[e.toLowerCase()] : m;
  });
}
function clean(s) {
  let t = s.replace(/<!\[CDATA\[|\]\]>/g, '');
  t = dec(t);
  t = t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
  t = dec(t).replace(/<[^>]+>/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}
function cut(t, n) {
  if (t.length <= n) return t;
  let c = t.slice(0, n);
  const i = c.lastIndexOf(' ');
  if (i > n * 0.6) c = c.slice(0, i);
  return c + '…';
}
function tag(b, name) {
  const m = new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i').exec(b);
  return m ? m[1].trim() : '';
}
const looksFeed = (b) => /<(rss|feed|rdf:rdf)[\s>]/i.test(b.slice(0, 600));

function parseFeed(body) {
  const out = [];
  const re = /<(item|entry)[\s>][\s\S]*?<\/\1>/gi;
  let m;
  while ((m = re.exec(body))) {
    const b = m[0];
    const title = clean(tag(b, 'title'));
    let desc = tag(b, 'description') || tag(b, 'summary') || tag(b, 'content:encoded') || tag(b, 'content');
    let link = clean(tag(b, 'link'));
    if (!link) { const lm = /<link[^>]*href="([^"]+)"/i.exec(b); link = lm ? dec(lm[1]) : ''; }
    if (title.length < 4) continue;
    let x = clean(desc).replace(/\s+[a-z0-9]+(?:-[a-z0-9]+)+\s*$/i, '').replace(/\s+(?:Webmaster|Admin)-[A-Za-z0-9]+\s*$/, '');
    out.push({ t: title, x: cut(x, 300), l: link });
    if (out.length >= 40) break;
  }
  return out;
}

function parseHtml(body, base) {
  const abs = (h) => { try { return new URL(dec(h), base).toString(); } catch (e) { return base; } };
  const out = [];
  const re = /<article[\s\S]*?<\/article>/gi;
  let m;
  while ((m = re.exec(body))) {
    const a = m[0];
    const h = /<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i.exec(a);
    if (!h) continue;
    const title = clean(h[1]);
    const ps = [];
    const pr = /<p[^>]*>([\s\S]*?)<\/p>/gi;
    let p;
    while ((p = pr.exec(a))) { const t = clean(p[1]); if (t.length > 30) ps.push(t); }
    const text = ps.join(' ');
    if (title.length < 4 || text.length < 40) continue;
    const lk = /<a[^>]*href="([^"]+)"/i.exec(h[0]);
    out.push({ t: title, x: cut(text, 300), l: lk ? abs(lk[1]) : base });
    if (out.length >= 40) return out;
  }
  if (out.length) return out;
  // запасной вариант: заголовки h2/h3 и абзацы под ними
  const parts = body.split(/(?=<h[23][\s>])/i);
  for (const part of parts) {
    const h = /^<h[23][^>]*>([\s\S]*?)<\/h[23]>/i.exec(part);
    if (!h) continue;
    const title = clean(h[1]);
    if (title.length < 4 || title.length > 140) continue;
    const rest = part.slice(h[0].length).split(/<h[1-3][\s>]/i)[0];
    const ps = [];
    const pr = /<p[^>]*>([\s\S]*?)<\/p>/gi;
    let p;
    while ((p = pr.exec(rest)) && ps.join(' ').length < 320) { const t = clean(p[1]); if (t.length > 20) ps.push(t); }
    const text = ps.join(' ');
    if (text.length < 40) continue;
    const lk = /<a[^>]*href="([^"]+)"/i.exec(h[0]);
    out.push({ t: title, x: cut(text, 300), l: lk ? abs(lk[1]) : base });
    if (out.length >= 40) break;
  }
  return out;
}

async function get(u) {
  const r = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xml,application/rss+xml,application/atom+xml,*/*' }, redirect: 'follow' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const buf = await r.arrayBuffer();
  if (buf.byteLength > 2000000) throw new Error('слишком большая страница');
  return new TextDecoder('utf-8', { fatal: false }).decode(buf);
}

export async function onRequestGet(ctx) {
  const u = new URL(ctx.request.url).searchParams.get('url') || '';
  if (u.length > 300 || !okHost(u)) return json({ ok: false, error: 'bad_url' }, 400);
  const cache = caches.default;
  const ck = new Request('https://cache.local/feed/' + encodeURIComponent(u));
  const hit = await cache.match(ck);
  if (hit) return hit;
  try {
    const body = await get(u);
    let tips = [];
    let via = 'html';
    if (looksFeed(body)) { tips = parseFeed(body); via = 'feed'; }
    else {
      const re = /<link[^>]+>/gi;
      let m;
      while ((m = re.exec(body))) {
        const l = m[0];
        if (/rel=["'][^"']*alternate/i.test(l) && /type=["'][^"']*(rss|atom)/i.test(l)) {
          const hm = /href=["']([^"']+)["']/i.exec(l);
          if (hm) {
            try {
              const fu = new URL(dec(hm[1]), u).toString();
              if (okHost(fu)) {
                const fb = await get(fu);
                if (looksFeed(fb)) { tips = parseFeed(fb); via = 'feed'; }
              }
            } catch (e) { /* пробуем разбор страницы */ }
          }
          break;
        }
      }
      if (!tips.length) { tips = parseHtml(body, u); via = 'html'; }
    }
    const res = json({ ok: true, via, tips }, 200, 3600);
    ctx.waitUntil(cache.put(ck, res.clone()));
    return res;
  } catch (e) {
    return json({ ok: false, error: String(e.message || e).slice(0, 120) }, 200, 60);
  }
}
