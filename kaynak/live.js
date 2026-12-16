// Canlı skorlar: tarayıcı ESPN'in herkese açık skor servisini her dakika okur.
(function () {
  const ESPN = { 'Süper Lig (Türkiye)': 'tur.1', 'Premier League (İngiltere)': 'eng.1', 'Championship (İngiltere 2)': 'eng.2', 'La Liga (İspanya)': 'esp.1', 'La Liga 2 (İspanya 2)': 'esp.2',
    'Serie A (İtalya)': 'ita.1', 'Serie B (İtalya 2)': 'ita.2', 'Bundesliga (Almanya)': 'ger.1', '2. Bundesliga (Almanya 2)': 'ger.2', 'Ligue 1 (Fransa)': 'fra.1', 'Ligue 2 (Fransa 2)': 'fra.2',
    'Eredivisie (Hollanda)': 'ned.1', 'Liga Portugal (Portekiz)': 'por.1', 'Pro League (Belçika)': 'bel.1', 'Premiership (İskoçya)': 'sco.1', 'Championship (İskoçya 2)': 'sco.2', 'Super League (Yunanistan)': 'gre.1', 'Série A (Brezilya)': 'bra.1', 'MLS (ABD)': 'usa.1', 'Bundesliga (Avusturya)': 'aut.1', 'Superliga (Danimarka)': 'den.1', 'Saudi Pro League (Suudi Arabistan)': 'ksa.1',
    'Şampiyonlar Ligi': 'uefa.champions', 'Avrupa Ligi': 'uefa.europa', 'Konferans Ligi': 'uefa.europa.conf' };
  const CUPS = new Set(['Şampiyonlar Ligi', 'Avrupa Ligi', 'Konferans Ligi']);
  const ALIAS = { 'istanbul basaksehir': 'Buyuksehyr', 'basaksehir': 'Buyuksehyr', 'fc cologne': 'FC Koln', 'cologne': 'FC Koln', 'sporting cp': 'Sp Lisbon', 'heart of midlothian': 'Hearts', 'racing santander': 'Santander', 'deportivo': 'La Coruna', 'deportivo la coruna': 'La Coruna', 'queens park rangers': 'QPR', 'wolverhampton wanderers': 'Wolves', 'athletic': 'Ath Bilbao', 'athletic bilbao': 'Ath Bilbao', 'atletico madrid': 'Ath Madrid', 'stade rennais': 'Rennes',
    'manchester united': 'Man United', 'manchester city': 'Man City', 'nottingham forest': "Nott'm Forest", 'sheffield wednesday': 'Sheffield Weds', 'sheffield united': 'Sheffield United', 'paris saint germain': 'Paris SG',
    'internazionale': 'Inter', 'bayer leverkusen': 'Leverkusen', 'borussia monchengladbach': "M'gladbach", 'eintracht frankfurt': 'Ein Frankfurt', 'real sociedad': 'Sociedad', 'celta vigo': 'Celta',
    'rayo vallecano': 'Vallecano', 'espanyol': 'Espanol', 'olympiacos': 'Olympiakos', 'sporting': 'Sp Lisbon', 'sporting braga': 'Braga', 'vitoria guimaraes': 'Guimaraes', 'west bromwich albion': 'West Brom',
    'tottenham hotspur': 'Tottenham', 'brighton hove albion': 'Brighton', 'borussia dortmund': 'Dortmund', 'olympique lyonnais': 'Lyon', 'olympique marseille': 'Marseille' };
  const DROP = new Set('fc cf ac as sc afc cd ud rc sd ss us fk sk sv vfb vfl tsg bsc ssc kv krc rsc fsv club de calcio the'.split(' '));
  const norm = (s) => String(s).replace(/ı/g, 'i').replace(/İ/g, 'I').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !DROP.has(w)).join(' ');
  const sim = (a, b) => { // Dice benzerliği (harf ikilileri)
    const bg = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; };
    const A = bg(a), B = bg(b); let n = 0; A.forEach((v, k) => { n += Math.min(v, B.get(k) || 0); });
    return (2 * n) / Math.max(1, a.length - 1 + b.length - 1);
  };
  const L = window.FSLIVE = { teams: {}, cache: {} };
  function best(name, league) {
    const n = norm(name), key = league + '|' + n;
    if (key in L.cache) return L.cache[key];
    const teams = L.teams[league] || [];
    const a = ALIAS[n];
    if (a && teams.includes(a)) return (L.cache[key] = a);
    let top = null, ts = 0;
    for (const t of teams) {
      const m = norm(t); if (!m || !n) continue;
      const s = m === n ? 3 : (` ${n} `.includes(` ${m} `) || ` ${m} `.includes(` ${n} `)) ? 2 : sim(m, n) + (m.split(' ')[0] === n.split(' ')[0] ? 0.3 : 0);
      if (s > ts) { ts = s; top = t; }
    }
    return (L.cache[key] = ts >= 0.62 ? top : null);
  }
  L._best = best;
  const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d).replace(/-/g, '');
  const dec = (v) => { const x = parseFloat(String(v || '').replace('+', '')); return x ? (x > 0 ? 1 + x / 100 : 1 + 100 / -x).toFixed(2) : ''; };
  const oddsOf = (c) => {
    const o = (c.odds && c.odds[0]) || {}, ml = o.moneyline || {}, pick = (d) => ((d && (d.close || d.open)) || {}).odds;
    let r = { oh: dec(pick(ml.home)), od: dec(pick(ml.draw)), oa: dec(pick(ml.away)), o25: '', u25: '' };
    if (!(r.oh && r.od && r.oa)) r = { oh: '', od: '', oa: '', o25: '', u25: '' };
    if (o.overUnder === 2.5 && o.total) { const ov = dec(pick(o.total.over)), un = dec(pick(o.total.under)); if (ov && un) { r.o25 = ov; r.u25 = un; } }
    return r;
  };
  const lodds = (c, state) => {
    const z = { lh: '', ld: '', la: '', lline: '', lov: '', lun: '' };
    if (state !== 'in') return z;
    const o = (c.odds && c.odds[0]) || {}, ml = o.moneyline || {}, t = o.total || {}, cur = (d) => (d && d.current) || {};
    const r = { lh: dec(cur(ml.home).odds), ld: dec(cur(ml.draw).odds), la: dec(cur(ml.away).odds), lline: '', lov: '', lun: '' };
    if (!(r.lh && r.ld && r.la)) { r.lh = r.ld = r.la = ''; }
    const m = /[ou]([\d.]+)/.exec(cur(t.over).line || ''), ov = dec(cur(t.over).odds), un = dec(cur(t.under).odds);
    if (m && ov && un) { r.lline = m[1]; r.lov = ov; r.lun = un; }
    return r;
  };
  const liveOf = (c, side, state) => {
    const K = ['hpos', 'apos', 'hsh', 'ash', 'hsot', 'asot', 'hcor', 'acor', 'hfl', 'afl', 'hyc', 'ayc', 'hrc', 'arc', 'olay', 'lh', 'ld', 'la', 'lline', 'lov', 'lun'];
    if (state !== 'in' && state !== 'post') return Object.fromEntries(K.map((k) => [k, '']));
    const st = (x) => Object.fromEntries((x.statistics || []).map((t) => [t.name, t.displayValue ?? '']));
    const H = st(side.home), A = st(side.away), ids = { [side.home.team.id]: 'h', [side.away.team.id]: 'a' };
    const card = { hy: 0, ay: 0, hr: 0, ar: 0 }, ev = [];
    (c.details || []).forEach((d) => {
      const t = (d.type && d.type.text) || '', w = ids[d.team && d.team.id] || '', clk = (d.clock && d.clock.displayValue) || '';
      const who = ((d.athletesInvolved || [])[0] || {}).displayName || '';
      if (/Yellow Card|Red Card/.test(t)) { const red = /Red/.test(t); if (w) card[w + (red ? 'r' : 'y')]++; ev.push(`${clk}~${red ? 'R' : 'Y'}~${who}~${w}`); }
      else if (d.scoringPlay || /Goal|Penalty - Scored/.test(t)) ev.push(`${clk}~${/Own Goal/.test(t) ? 'O' : /Penalty/.test(t) ? 'P' : 'G'}~${who}~${w}`);
    });
    return { hpos: H.possessionPct ?? '', apos: A.possessionPct ?? '', hsh: H.totalShots ?? '', ash: A.totalShots ?? '', hsot: H.shotsOnTarget ?? '', asot: A.shotsOnTarget ?? '',
      hcor: H.wonCorners ?? '', acor: A.wonCorners ?? '', hfl: H.foulsCommitted ?? '', afl: A.foulsCommitted ?? '', hyc: card.hy, ayc: card.ay, hrc: card.hr, arc: card.ar, olay: ev.join('|'), ...lodds(c, state) };
  };
  const ukParts = (ts) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(ts).map((x) => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }; };
  const clock = (ts) => new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ts);

  L.start = function (base, refresh, stamp) {
    if (location.protocol !== 'file:' && !/github\.io$/.test(location.hostname)) { // claude.ai sayfası dışarıdan veri çekemez; görev saatlik yeniler
      const b = document.querySelector('.fs-snap');
      if (b) {
        b.classList.add('on', 'tam');
        b.textContent = `🕐 Bu kopya saatte bir yenilenir (son: ${stamp}, TR saati). Canlı skor, arama, kadrolar ve canlı saha yalnızca sitenin tam halinde çalışır: `;
        const a = document.createElement('a'); a.href = 'https://ealtindag2105-oss.github.io/cokekstrafutbol/'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'tam siteyi aç ↗'; b.append(a);
      }
      return;
    }
    // ESPN takım numarası -> sayfadaki takım adı ve kupada yerli ligi (skor dosyasından)
    const idName = new Map(), cupLg = new Map();
    base.skorlar.forEach((r) => { if (r.hid) idName.set(r.hid, r.home); if (r.aid) idName.set(r.aid, r.away); if (CUPS.has(r.league)) { cupLg.set(r.home, r.hlg || ''); cupLg.set(r.away, r.alg || ''); } });
    base.matches.concat(base.fixtures).forEach((r) => { const s = L.teams[r.league] || (L.teams[r.league] = []); [r.home, r.away].forEach((t) => { if (!s.includes(t)) s.push(t); }); });
    const banner = document.querySelector('.fs-snap');
    const toast = document.createElement('div'); toast.className = 'fs-toast'; toast.hidden = true; document.body.append(toast);
    let toastT; const say = (t) => { toast.textContent = t; toast.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toast.hidden = true; }, 9000); };
    const events = new Map(); // espn id -> satır
    let first = true, lastFull = 0;
    async function pull(pairs) {
      const res = await Promise.allSettled(pairs.map(([lg, d]) => fetch(`https://site.web.api.espn.com/apis/site/v2/sports/soccer/${ESPN[lg]}/scoreboard?dates=${d}`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((j) => [lg, j])));
      let ok = 0, changed = false; const goals = [], golEv = [];
      res.forEach((r) => {
        if (r.status !== 'fulfilled') return; ok++;
        const [lg, j] = r.value;
        (j.events || []).forEach((e) => {
          const c = e.competitions && e.competitions[0]; if (!c) return;
          const side = {}; c.competitors.forEach((x) => { side[x.homeAway] = x; });
          if (!side.home || !side.away) return;
          const cup = CUPS.has(lg), h = idName.get(side.home.team.id) || (cup ? side.home.team.displayName : best(side.home.team.displayName, lg)), a = idName.get(side.away.team.id) || (cup ? side.away.team.displayName : best(side.away.team.displayName, lg)); if (!h || !a) return;
          const st = e.status.type || {}, name = st.name || '';
          const state = /POSTPONED|CANCELED|ABANDONED|SUSPENDED/.test(name) ? 'ert' : st.state || '';
          const ts = Date.parse(e.date);
          const row = { league: lg, day: ymd(ts), home: h, away: a, hid: side.home.team.id, aid: side.away.team.id, eid: e.id, hlg: cup ? cupLg.get(h) || '' : '', alg: cup ? cupLg.get(a) || '' : '', hg: side.home.score ?? '', ag: side.away.score ?? '', state, clock: e.status.displayClock || '', kickoff: e.date, updated: new Date().toISOString(), ts, ...oddsOf(c), ...liveOf(c, side, state), hid: side.home.team.id || '', aid: side.away.team.id || '' };
          const old = events.get(e.id);
          if (!old || old.hg !== row.hg || old.ag !== row.ag || old.state !== row.state || old.clock !== row.clock || old.olay !== row.olay || old.hcor !== row.hcor || old.acor !== row.acor || old.hsh !== row.hsh || old.ash !== row.ash || old.lh !== row.lh || old.lline !== row.lline || old.lov !== row.lov) {
            changed = true;
            if (old && !first && state === 'in' && (+row.hg + +row.ag) > (+old.hg + +old.ag)) { goals.push(`⚽ GOL! ${h} ${row.hg}-${row.ag} ${a} (${row.clock})`); golEv.push({ kind: 'gol', home: h, away: a, hg: row.hg, ag: row.ag, clock: row.clock, scorer: +row.hg > +old.hg ? h : a }); }
            if (old && !first && state === 'post' && old.state === 'in') { goals.push(`🏁 Maç bitti: ${h} ${row.hg}-${row.ag} ${a}`); golEv.push({ kind: 'son', home: h, away: a, hg: row.hg, ag: row.ag }); }
          }
          events.set(e.id, row);
          const fx = base.fixtures.find((f) => f.league === lg && f.home === h && f.away === a);
          if (cup) { /* kupa maçları skor dosyasından gelir */ } else if (!fx && state !== 'ert' && ts > Date.now() - 2 * 864e5) {
            const u = ukParts(ts); base.fixtures.push({ league: lg, date: u.date, time: u.time, home: h, away: a, oh: row.oh, od: row.od, oa: row.oa, o25: row.o25, u25: row.u25, oddsSrc: 'espn' }); changed = true;
          } else if (fx && !(+fx.oh > 0) && row.oh) { Object.assign(fx, { oh: row.oh, od: row.od, oa: row.oa, o25: row.o25, u25: row.u25, oddsSrc: 'espn' }); changed = true; }
        });
      });
      if (changed) {
        const live = [...events.values()], keys = new Set(live.map((r) => r.league + '|' + r.home + '|' + r.away));
        base.skorlar = base.skorlar.filter((r) => !keys.has(r.league + '|' + r.home + '|' + r.away)).concat(live);
        refresh();
      }
      if (goals.length) say(goals.join('\n'));
      if (golEv.length && typeof window.FSGOL === 'function') { try { window.FSGOL(golEv); } catch (e) { /* bildirim hatası sayfayı bozmasın */ } }
      if (banner) {
        banner.classList.toggle('on', ok > 0);
        banner.textContent = ok > 0
          ? `🟢 Skorlar canlı: her 15 saniyede kendiliğinden yenilenir (son kontrol ${new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(Date.now())}). Puan durumu ve takım istatistikleri ${stamp} itibarıyla${location.protocol === 'file:' ? '; onlar için arada yeni dosya iste.' : ' (her saat yenilenir).'}`
          : `⚠️ Şu an canlı skorlar alınamıyor (internet yok mu?). ${stamp} anındaki veriler gösteriliyor; tekrar denenecek.`;
      }
      first = false;
    }
    const days = () => [-1, 0, 1, 2].map((k) => ymd(Date.now() + k * 864e5));
    async function tick() {
      try {
        const now = Date.now();
        if (now - lastFull > 15 * 60e3) { lastFull = now; await pull(Object.keys(ESPN).flatMap((lg) => days().map((d) => [lg, d]))); return; }
        const hot = new Set([...events.values()].filter((r) => r.state === 'in' || (r.state === 'pre' && r.ts < now + 10 * 60e3 && r.ts > now - 4 * 3600e3)).map((r) => r.league + '|' + r.day));
        if (hot.size) await pull([...hot].map((k) => k.split('|')));
        else if (banner && banner.classList.contains('on')) banner.textContent = banner.textContent.replace(/son kontrol [\d:]+/, `son kontrol ${new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now)}`);
      } catch (e) { console.error(e); }
    }
    tick(); setInterval(tick, 15e3);

    // NBA: oynanan maç varsa 15 saniyede, yoksa 10 dakikada bir yenile. Maç başlayınca kaybolan oranlar ve sezon ortalamaları eski satırdan kalır.
    const bk = new Map((base.nba || []).map((r) => [r.home + '|' + r.away + '|' + r.day, r]));
    let bkLast = 0;
    const trDay = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(t);
    async function bkTick() {
      const now = Date.now();
      const hot = [...bk.values()].some((r) => r.state === 'in' || (r.state === 'pre' && Date.parse(r.kickoff) < now + 10 * 60e3 && Date.parse(r.kickoff) > now - 5 * 3600e3));
      if (!hot && now - bkLast < 10 * 60e3) return;
      bkLast = now;
      const want = new Set([-1, 0, 1, 2].map((k) => trDay(now + k * 864e5)));
      const res = await Promise.allSettled([-1, 0, 1].map((k) => fetch(`https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${ymd(now + k * 864e5)}`).then((r) => (r.ok ? r.json() : Promise.reject(r.status)))));
      let changed = false;
      const S = (t, ...ns) => { const m = {}; (t.statistics || []).forEach((x) => { m[x.name] = x.displayValue; }); for (const n of ns) if (m[n]) return m[n]; return ''; };
      const R = (t, k) => { const x = (t.records || []).find((r) => r.type === k); return x ? x.summary : ''; };
      const LD = (t) => (t.leaders || []).filter((l) => ({ points: 1, rebounds: 1, assists: 1, pointsPerGame: 1, reboundsPerGame: 1, assistsPerGame: 1 })[l.name] && l.leaders && l.leaders[0]).slice(0, 3)
        .map((l) => `${l.leaders[0].athlete.shortName} ${l.leaders[0].displayValue} ${/point/.test(l.name) ? 'sayı' : /rebound/.test(l.name) ? 'ribaund' : 'asist'}`).join(' · ');
      res.forEach((r) => {
        if (r.status !== 'fulfilled') return;
        (r.value.events || []).forEach((e) => {
          const c = e.competitions && e.competitions[0]; if (!c) return;
          const side = {}; c.competitors.forEach((x) => { side[x.homeAway] = x; });
          if (!side.home || !side.away) return;
          const ts = Date.parse(e.date), day = trDay(ts); if (!want.has(day)) return;
          const st = e.status || {}, ty = st.type || {}, state = /POSTPONED|CANCELED|SUSPENDED/.test(ty.name || '') ? 'ert' : ty.state || '';
          const h = side.home, a = side.away, pre = state === 'pre', key = h.team.displayName + '|' + a.team.displayName + '|' + day, old = bk.get(key) || {};
          const o = (c.odds && c.odds[0]) || {}, ml = o.moneyline || {}, pk = (d) => ((d && (d.close || d.current || d.open)) || {}).odds;
          let oh = dec(pk(ml.home)), oa = dec(pk(ml.away));
          if (!(oh && oa)) { oh = old.oh || ''; oa = old.oa || ''; }
          const row = { league: 'NBA', day, kickoff: e.date, state, clock: ty.shortDetail || '', period: st.period || '', dclock: st.displayClock || '', home: h.team.displayName, away: a.team.displayName,
            hab: h.team.abbreviation || '', aab: a.team.abbreviation || '', hlogo: h.team.logo || '', alogo: a.team.logo || '', hs: pre ? '' : h.score ?? '', as: pre ? '' : a.score ?? '',
            hrec: R(h, 'total'), arec: R(a, 'total'), hrec2: R(h, 'home'), arec2: R(a, 'road'),
            hq: (h.linescores || []).map((x) => x.displayValue).join('-'), aq: (a.linescores || []).map((x) => x.displayValue).join('-'),
            oh, oa, spread: o.spread ?? old.spread ?? '', total: o.overUnder ?? old.total ?? '',
            hppg: pre ? S(h, 'avgPoints') : old.hppg || '', appg: pre ? S(a, 'avgPoints') : old.appg || '',
            hfg: S(h, 'fieldGoalPct'), afg: S(a, 'fieldGoalPct'), h3p: S(h, 'threePointFieldGoalPct', 'threePointPct'), a3p: S(a, 'threePointFieldGoalPct', 'threePointPct'),
            hreb: pre ? S(h, 'avgRebounds') : S(h, 'rebounds'), areb: pre ? S(a, 'avgRebounds') : S(a, 'rebounds'), hast: pre ? S(h, 'avgAssists') : S(h, 'assists'), aast: pre ? S(a, 'avgAssists') : S(a, 'assists'),
            hldr: LD(h), aldr: LD(a), updated: new Date().toISOString(), hinj: old.hinj || '', ainj: old.ainj || '' };
          if (old.state !== row.state || old.hs !== String(row.hs) || old.as !== String(row.as) || old.clock !== row.clock) changed = true;
          Object.keys(row).forEach((k) => { if (row[k] != null) row[k] = String(row[k]); });
          bk.set(key, row);
        });
      });
      if (changed) { base.nba = [...bk.values()]; refresh(); }
    }
    bkTick(); setInterval(() => bkTick().catch((e) => console.error(e)), 15e3);
  };
})();
