// Çok Ekstra Futbol: sayfa kapalıyken gol bildirimi (Cloudflare Worker, ücretsiz plan)
// Her dakika ESPN skorlarına bakar; abonelerin takımında gol olursa / maç biterse Web Push gönderir.
// Push mesajı boş gider (şifreleme gerekmez); telefon bildirimi gösterirken metni /son adresinden alır.
// Gerekenler: KV bağlantısı SUBS, zamanlayıcı "* * * * *". VAPID anahtarları ilk istekte üretilip KV'de saklanır.
const SITE = 'https://ealtindag2105-oss.github.io/cokekstrafutbol/';
const ORIGIN = 'https://ealtindag2105-oss.github.io';
const CORS = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'content-type' };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', ...CORS } });
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha = async (t) => b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))).slice(0, 22);

async function keys(env) {
  let k = await env.SUBS.get('vapid', 'json');
  if (!k) {
    const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    k = { pub: b64u(await crypto.subtle.exportKey('raw', p.publicKey)), jwk: await crypto.subtle.exportKey('jwk', p.privateKey) };
    await env.SUBS.put('vapid', JSON.stringify(k));
  }
  return k;
}
async function vapidJwt(k, aud) {
  const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const data = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE });
  const key = await crypto.subtle.importKey('jwk', k.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(data));
  return data + '.' + b64u(sig);
}
async function push(k, sub) {
  const aud = new URL(sub.endpoint).origin;
  const r = await fetch(sub.endpoint, { method: 'POST', headers: { Authorization: `vapid t=${await vapidJwt(k, aud)}, k=${k.pub}`, TTL: '600', Urgency: 'high', 'Content-Length': '0' } });
  return r.status;
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (u.pathname === '/vapid') return json({ key: (await keys(env)).pub });
    if (u.pathname === '/abone' && req.method === 'POST') {
      const b = await req.json().catch(() => null);
      if (!b || !b.sub || !b.sub.endpoint || !Array.isArray(b.teams)) return json({ ok: false }, 400);
      const id = await sha(b.sub.endpoint), all = (await env.SUBS.get('all', 'json')) || {};
      const teams = b.teams.slice(0, 5).map((t) => ({ id: String(t.id || ''), lg: String(t.lg || ''), name: String(t.name || '').slice(0, 60) })).filter((t) => t.id && /^[a-z0-9.]+$/.test(t.lg));
      if (Object.keys(all).length >= 2000 && !all[id]) return json({ ok: false, full: true }, 503);
      all[id] = { sub: { endpoint: b.sub.endpoint }, teams, at: Date.now() };
      await env.SUBS.put('all', JSON.stringify(all));
      return json({ ok: true, id });
    }
    if (u.pathname === '/iptal' && req.method === 'POST') {
      const b = await req.json().catch(() => ({})), all = (await env.SUBS.get('all', 'json')) || {};
      if (b.id && all[b.id]) { delete all[b.id]; await env.SUBS.put('all', JSON.stringify(all)); }
      return json({ ok: true });
    }
    if (u.pathname === '/son') {
      // Bildirimi gösterirken: bu aboneye ait son 10 dakikadaki olaylar
      const all = (await env.SUBS.get('all', 'json')) || {}, me = all[u.searchParams.get('id') || ''];
      const st = (await env.SUBS.get('state', 'json')) || { ev: [] }, ids = new Set(((me || {}).teams || []).map((t) => t.id));
      return json({ ev: st.ev.filter((e) => e.ts > Date.now() - 6e5 && (ids.has(e.hid) || ids.has(e.aid))) });
    }
    return json({ ok: true, info: 'Çok Ekstra Futbol bildirim servisi' });
  },

  async scheduled(_ev, env, ctx) {
    const all = (await env.SUBS.get('all', 'json')) || {}, subs = Object.entries(all);
    if (!subs.length) return;
    const lgs = [...new Set(subs.flatMap(([, s]) => s.teams.map((t) => t.lg)))].slice(0, 30);
    const st = (await env.SUBS.get('state', 'json')) || { m: {}, ev: [] }, evs = [];
    let changed = false;
    await Promise.all(lgs.map(async (lg) => {
      const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg}/scoreboard`).catch(() => null);
      if (!r || !r.ok) return;
      const j = await r.json().catch(() => ({}));
      (j.events || []).forEach((e) => {
        const c = (e.competitions || [])[0]; if (!c) return;
        const side = {}; (c.competitors || []).forEach((x) => { side[x.homeAway] = x; });
        if (!side.home || !side.away) return;
        const s = (e.status || {}).type || {}, state = s.state || '', hg = +side.home.score || 0, ag = +side.away.score || 0;
        if (state === 'pre') return;
        const old = st.m[e.id], now = [hg, ag, state];
        if (old && old[0] === hg && old[1] === ag && old[2] === state) return;
        st.m[e.id] = now; changed = true;
        if (!old) return; // ilk görüşte bildirim yok
        const base = { eid: e.id, hid: side.home.team.id, aid: side.away.team.id, home: side.home.team.shortDisplayName || side.home.team.displayName, away: side.away.team.shortDisplayName || side.away.team.displayName, hg, ag, clock: (e.status || {}).displayClock || '', ts: Date.now() };
        if (state === 'in' && hg + ag > old[0] + old[1]) evs.push({ ...base, kind: 'gol', by: hg > old[0] ? 'h' : 'a' });
        else if (state === 'post' && old[2] === 'in') evs.push({ ...base, kind: 'son' });
      });
    }));
    if (!changed) return;
    // Biten maçları bir gün sonra unut
    st.ev = [...evs, ...st.ev].filter((e) => e.ts > Date.now() - 864e5).slice(0, 100);
    if (Object.keys(st.m).length > 600) st.m = Object.fromEntries(Object.entries(st.m).slice(-400));
    await env.SUBS.put('state', JSON.stringify(st));
    if (!evs.length) return;
    const k = await keys(env), dead = [];
    const hit = subs.filter(([, s]) => s.teams.some((t) => evs.some((e) => e.hid === t.id || e.aid === t.id))).slice(0, 40);
    await Promise.all(hit.map(async ([id, s]) => { const code = await push(k, s.sub).catch(() => 0); if (code === 404 || code === 410) dead.push(id); }));
    if (dead.length) { dead.forEach((id) => delete all[id]); ctx.waitUntil(env.SUBS.put('all', JSON.stringify(all))); }
  },
};
