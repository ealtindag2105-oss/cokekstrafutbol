window.FS = {
  LEAGUES: [
    ['Süper Lig (Türkiye)', '🇹🇷', 'Süper Lig'],
    ['Premier League (İngiltere)', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'Premier League'], ['Championship (İngiltere 2)', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'Championship', 2],
    ['La Liga (İspanya)', '🇪🇸', 'La Liga'], ['La Liga 2 (İspanya 2)', '🇪🇸', 'La Liga 2', 2],
    ['Serie A (İtalya)', '🇮🇹', 'Serie A'], ['Serie B (İtalya 2)', '🇮🇹', 'Serie B', 2],
    ['Bundesliga (Almanya)', '🇩🇪', 'Bundesliga'], ['2. Bundesliga (Almanya 2)', '🇩🇪', '2. Bundesliga', 2],
    ['Ligue 1 (Fransa)', '🇫🇷', 'Ligue 1'], ['Ligue 2 (Fransa 2)', '🇫🇷', 'Ligue 2', 2],
    ['Eredivisie (Hollanda)', '🇳🇱', 'Eredivisie'], ['Liga Portugal (Portekiz)', '🇵🇹', 'Liga Portugal'],
    ['Pro League (Belçika)', '🇧🇪', 'Pro League'],
    ['Premiership (İskoçya)', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', 'Premiership'], ['Championship (İskoçya 2)', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', 'Championship', 2],
    ['Super League (Yunanistan)', '🇬🇷', 'Super League'],
    ['Bundesliga (Avusturya)', '🇦🇹', 'Bundesliga'], ['Superliga (Danimarka)', '🇩🇰', 'Superliga'], ['Saudi Pro League (Suudi Arabistan)', '🇸🇦', 'Saudi Pro League'],
    ['Série A (Brezilya)', '🇧🇷', 'Brasileirão'], ['MLS (ABD)', '🇺🇸', 'MLS'],
    ['Şampiyonlar Ligi', '🏆', 'Şampiyonlar Ligi', 'cup'], ['Avrupa Ligi', '🟠', 'Avrupa Ligi', 'cup'], ['Konferans Ligi', '🟢', 'Konferans Ligi', 'cup'],
  ],
  CUPS: new Set(['Şampiyonlar Ligi', 'Avrupa Ligi', 'Konferans Ligi']),
  league: () => dash.params().league || 'Süper Lig (Türkiye)',
  r1: (v) => Math.round(v * 10) / 10,
  hue(name) { let h = 0; for (const c of String(name)) h = (h * 31 + c.codePointAt(0)) % 360; return h >= 75 && h <= 175 ? h + 130 : h; }, // yeşil tonları atlanır
  color(name) { return `hsl(${FS.hue(name)} 62% 45%)`; },
  initials(name) { const w = String(name).replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/); return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 3)).toUpperCase(); },
  badge(el, name) {
    el.classList.remove('logo');
    el.title = name || '';
    if (!name) { el.textContent = ''; el.style.background = 'var(--color-border-line)'; return; }
    const plain = () => { el.classList.remove('logo'); el.textContent = FS.initials(name); el.style.background = `linear-gradient(135deg, ${FS.color(name)}, hsl(${FS.hue(name)} 62% 28%))`; };
    const id = FS.logoId(name);
    if (!id) { plain(); return; }
    // Takım logosu ESPN'den; yüklenemezse renkli baş harf rozeti
    el.textContent = '';
    el.classList.add('logo');
    el.style.background = '#fff';
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => { if (!img.dataset.big) { img.dataset.big = '1'; img.src = `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`; return; } img.remove(); plain(); };
    // Küçük boyutlu logo (500 piksellik asıl dosya ~150 KB, bu ~8 KB)
    img.src = `https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/${id}.png&w=80&h=80`;
    el.append(img);
  },
  // ESPN takım kimlikleri, skorlar verisinden (takım adı → kimlik)
  logoId(name) {
    const d = typeof dash !== 'undefined' && dash.data ? dash.data('skorlar') : null, rows = d && d.status === 'ok' ? d.data : null;
    if (!rows) return '';
    if (FS._lmSrc !== rows) { const m = {}; rows.forEach((r) => { if (r.hid) m[r.home] = r.hid; if (r.aid) m[r.away] = r.aid; }); FS._lm = m; FS._lmSrc = rows; }
    return FS._lm[name] || '';
  },
  rows(matches, league) {
    const k = ['hg', 'ag', 'hs', 'as', 'hst', 'ast', 'hc', 'ac', 'hy', 'ay', 'hr', 'ar'];
    return matches.filter((m) => m.league === league).map((m) => {
      const o = { ...m };
      k.forEach((c) => { o[c] = m[c] === '' || m[c] == null ? 0 : +m[c]; });
      return o;
    }).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  },
  // Her takımın kendi bakış açısından maç listesi (tarih sırasıyla)
  persp(ms) {
    const t = {};
    const add = (team, g) => (t[team] || (t[team] = [])).push(g);
    for (const m of ms) {
      add(m.home, { gf: m.hg, ga: m.ag, home: true, opp: m.away, date: m.date, sh: m.hs, sot: m.hst, cor: m.hc, yc: m.hy, rc: m.hr });
      add(m.away, { gf: m.ag, ga: m.hg, home: false, opp: m.home, date: m.date, sh: m.as, sot: m.ast, cor: m.ac, yc: m.ay, rc: m.ar });
    }
    return t;
  },
  agg(team, list) {
    let w = 0, d = 0, l = 0, gf = 0, ga = 0;
    const res = [];
    for (const g of list) {
      gf += g.gf; ga += g.ga;
      if (g.gf > g.ga) { w++; res.push('G'); } else if (g.gf < g.ga) { l++; res.push('M'); } else { d++; res.push('B'); }
    }
    return { team, p: list.length, w, d, l, gf, ga, gd: gf - ga, pts: 3 * w + d, form: res.slice(-5).join('') };
  },
  table(ms, mode) {
    const P = FS.persp(ms);
    return Object.entries(P).map(([t, list]) => {
      let L = list;
      if (mode === 'ev') L = list.filter((g) => g.home);
      else if (mode === 'dep') L = list.filter((g) => !g.home);
      else if (mode === 'son5') L = list.slice(-5);
      else if (mode === 'son10') L = list.slice(-10);
      return FS.agg(t, L);
    })
      .sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || x.team.localeCompare(y.team, 'tr'))
      .map((r, i) => ({ rank: i + 1, team: r.team, p: r.p, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga, gd: r.gd, pts: r.pts, form: r.form }));
  },
  pick(standings) {
    const t = dash.params().team;
    return standings.some((r) => r.team === t) ? t : (standings[0] && standings[0].team);
  },
  rakip(standings) {
    const a = FS.pick(standings), b = dash.params().rakip;
    if (b && b !== a && standings.some((r) => r.team === b)) return b;
    const o = standings.find((r) => r.team !== a);
    return o ? o.team : null;
  },
  side(ms, team) {
    let p = 0, pts = 0, gf = 0, ga = 0, sh = 0, sot = 0, cor = 0;
    const hr = [0, 0, 0], ar = [0, 0, 0];
    for (const m of ms) {
      if (m.home !== team && m.away !== team) continue;
      const h = m.home === team, f = h ? m.hg : m.ag, a = h ? m.ag : m.hg;
      p++; gf += f; ga += a; sh += h ? m.hs : m.as; sot += h ? m.hst : m.ast; cor += h ? m.hc : m.ac;
      const i = f > a ? 0 : f === a ? 1 : 2;
      pts += [3, 1, 0][i]; (h ? hr : ar)[i]++;
    }
    const n = p || 1;
    return { p, ppg: Math.round((pts / n) * 100) / 100, gfpg: FS.r1(gf / n), gapg: FS.r1(ga / n), shpg: FS.r1(sh / n), sotpg: FS.r1(sot / n), corpg: FS.r1(cor / n), homeRec: hr.join('-'), awayRec: ar.join('-') };
  },
  lean(h, a) { const d = h.ppg + 0.3 - a.ppg; return d > 0.4 ? 'Ev sahibi' : d < -0.4 ? 'Deplasman' : 'Dengeli'; },
  pickFx(fx, standings) {
    const k = dash.params().mac;
    if (fx.some((f) => f.key === k)) return k;
    const t = FS.pick(standings);
    const mine = fx.find((f) => f.home === t || f.away === t);
    return mine ? mine.key : (fx[0] && fx[0].key);
  },
};

// Sezon sonuçlarına, kaynağa henüz düşmemiş biten maçlar ve (canli ise) oynanan maçlar anlık skorla eklenir
FS.liveRows = (matches, skorlar, league, canli) => {
  const ms = FS.rows(matches, league), have = {};
  ms.forEach((m) => { (have[m.home + '|' + m.away] || (have[m.home + '|' + m.away] = [])).push(Date.parse(m.date + 'T12:00:00Z')); });
  const n = (v) => (v === '' || v == null ? 0 : +v || 0), add = [];
  (skorlar || []).forEach((r) => {
    if (r.league !== league || r.hg === '' || r.hg == null || !(r.state === 'post' || (canli && r.state === 'in'))) return;
    const t = Date.parse(r.day + 'T12:00:00Z');
    if ((have[r.home + '|' + r.away] || []).some((x) => Math.abs(x - t) <= 3 * 864e5)) return;
    add.push({ league, date: r.day, home: r.home, away: r.away, hg: n(r.hg), ag: n(r.ag), hs: n(r.hsh), as: n(r.ash), hst: n(r.hsot), ast: n(r.asot), hc: n(r.hcor), ac: n(r.acor), hy: n(r.hyc), ay: n(r.ayc), hr: n(r.hrc), ar: n(r.arc), live: r.state === 'in', clock: r.clock || '' });
  });
  return add.length ? ms.concat(add).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) : ms;
};

dash.calc('standings', {
  inputs: ['matches', 'skorlar'],
  title: 'Puan durumu (genel)',
  description: 'Seçili ligin tüm maç sonuçlarından hesaplanan puan tablosu: galibiyet 3, beraberlik 1 puan; eşitlikte averaj, sonra atılan gol. Biten ve oynanan maçlar canlı skorla anında sayılır.',
  fn: (matches, skorlar) => FS.table(FS.liveRows(matches, skorlar, FS.league(), true), 'genel'),
});

dash.calc('tablo', {
  inputs: ['matches', 'skorlar'],
  title: 'Puan durumu (seçili görünüm)',
  description: 'Seçili görünüme göre puan tablosu: genel, yalnız iç saha maçları, yalnız deplasman maçları, ya da her takımın son 5 / son 10 maçı. Oynanan maçlar anlık skorla sayılır; live = takımın şu anki maçı (skor kendi açısından, dakika), move = canlı skorlar yüzünden sıradaki değişim (+ yükseldi).',
  fn: (matches, skorlar) => {
    const lg = FS.league(), mode = dash.params().tablo || 'genel';
    const rows = FS.liveRows(matches, skorlar, lg, true), now = FS.table(rows, mode);
    const lv = rows.filter((m) => m.live);
    if (!lv.length) return now;
    const before = Object.fromEntries(FS.table(rows.filter((m) => !m.live), mode).map((r) => [r.team, r.rank])), L = {};
    lv.forEach((m) => { L[m.home] = { gf: m.hg, ga: m.ag, opp: m.away, clock: m.clock }; L[m.away] = { gf: m.ag, ga: m.hg, opp: m.home, clock: m.clock }; });
    return now.map((r) => ({ ...r, live: L[r.team] ? `${L[r.team].gf}-${L[r.team].ga}|${L[r.team].clock}|${L[r.team].opp}` : '', move: before[r.team] ? before[r.team] - r.rank : 0 }));
  },
});

dash.calc('guncel', {
  inputs: ['matches'],
  title: 'Verinin güncelliği',
  description: 'Verideki en son oynanan maçın tarihi (tüm ligler).',
  fn: (matches) => (matches.length ? [{ last: d3.max(matches, (m) => m.date) }] : []),
});

dash.calc('ozet', {
  inputs: ['standings'],
  title: 'Liderlik özeti',
  description: 'Puan durumunun ilk iki takımı ve aralarındaki puan farkı.',
  fn: (standings) => (standings.length < 2 ? [] : [{ leader: standings[0].team, leaderPts: standings[0].pts, second: standings[1].team, gap: standings[0].pts - standings[1].pts }]),
});

dash.calc('team', {
  inputs: ['matches', 'standings', 'fixtures', 'skorlar'],
  title: 'Seçili takımın özeti',
  description: 'Seçili takımın puanı, sırası, golleri, maç başına şut, isabetli şut, korner ve sarı kart ortalamaları; karşılaştığı rakiplerin bugünkü ortalama sırası ve sıradaki rakibi.',
  fn: (matches, standings, fixtures, skorlar) => {
    const team = FS.pick(standings);
    if (!team) return [];
    const s = standings.find((r) => r.team === team);
    const rk = Object.fromEntries(standings.map((r) => [r.team, r.rank]));
    const L = FS.persp(FS.liveRows(matches, skorlar, FS.league(), true))[team] || [];
    const n = L.length || 1, sum = (f) => L.reduce((a, g) => a + f(g), 0);
    const nx = fixtures.filter((f) => f.league === FS.league() && (f.home === team || f.away === team))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
    const next = nx ? (nx.home === team ? nx.away : nx.home) : '';
    return [{
      team, rank: s.rank, teams: standings.length, p: s.p, w: s.w, d: s.d, l: s.l, pts: s.pts,
      gf: s.gf, ga: s.ga, gd: s.gd, form: s.form, winpct: Math.round((s.w / n) * 100),
      gfpg: FS.r1(s.gf / n), gapg: FS.r1(s.ga / n), shpg: FS.r1(sum((g) => g.sh) / n), sotpg: FS.r1(sum((g) => g.sot) / n),
      corpg: FS.r1(sum((g) => g.cor) / n), ycpg: FS.r1(sum((g) => g.yc) / n),
      oppRank: FS.r1(sum((g) => rk[g.opp] || 0) / n), next, nextRank: next ? rk[next] : '', nextVenue: nx ? (nx.home === team ? 'iç saha' : 'deplasman') : '',
    }];
  },
});

dash.calc('ligort', {
  inputs: ['matches'],
  title: 'Lig ortalaması',
  description: 'Seçili ligde bir takımın maç başına ortalama golü, şutu, isabetli şutu, korneri ve sarı kartı; ayrıca oynanan maç sayısı ve maç başına toplam gol.',
  fn: (matches) => {
    const ms = FS.rows(matches, FS.league());
    if (!ms.length) return [];
    const n = ms.length, sum = (f) => ms.reduce((a, m) => a + f(m), 0);
    const goals = sum((m) => m.hg + m.ag);
    return [{
      matches: n, gpm: FS.r1(goals / n), gfpg: FS.r1(goals / (2 * n)), gapg: FS.r1(goals / (2 * n)),
      shpg: FS.r1(sum((m) => m.hs + m.as) / (2 * n)), sotpg: FS.r1(sum((m) => m.hst + m.ast) / (2 * n)),
      corpg: FS.r1(sum((m) => m.hc + m.ac) / (2 * n)), ycpg: FS.r1(sum((m) => m.hy + m.ay) / (2 * n)),
    }];
  },
});

dash.calc('teamGames', {
  inputs: ['matches', 'standings'],
  title: 'Seçili takımın maçları',
  description: 'Seçili takımın bu sezonki her maçı: rakip, iç saha ya da deplasman, attığı ve yediği gol.',
  fn: (matches, standings) => {
    const team = FS.pick(standings);
    if (!team) return [];
    return (FS.persp(FS.rows(matches, FS.league()))[team] || []).map((g, i) => ({
      no: i + 1, date: g.date, opp: g.opp, venue: g.home ? 'İç saha' : 'Deplasman', gf: g.gf, ga: g.ga, res: g.gf > g.ga ? 'G' : g.gf < g.ga ? 'M' : 'B',
    }));
  },
});

dash.calc('gidisat', {
  inputs: ['matches', 'standings'],
  title: 'Puan gidişatı',
  description: 'Seçili takımın, liderin ve karşılaştırma takımının her maçtan sonraki toplam puanı.',
  fn: (matches, standings) => {
    const P = FS.persp(FS.rows(matches, FS.league()));
    const teams = [...new Set([FS.pick(standings), standings[0] && standings[0].team, FS.rakip(standings)].filter(Boolean))];
    const out = [];
    teams.forEach((t) => {
      let pts = 0;
      (P[t] || []).forEach((g, i) => { pts += g.gf > g.ga ? 3 : g.gf === g.ga ? 1 : 0; out.push({ team: t, no: i + 1, date: g.date, opp: g.opp, pts }); });
    });
    return out;
  },
});

dash.calc('ikili', {
  inputs: ['matches', 'standings'],
  title: 'İki takım karşılaştırması',
  description: 'Seçili takım ile seçilen ikinci takımın sırası ve maç başına puan, gol, yenilen gol, şut, isabetli şut ve korner ortalamaları.',
  fn: (matches, standings) => {
    const a = FS.pick(standings), b = FS.rakip(standings);
    if (!a || !b) return [];
    const ms = FS.rows(matches, FS.league()), A = FS.side(ms, a), B = FS.side(ms, b);
    const rk = Object.fromEntries(standings.map((r) => [r.team, r.rank]));
    return [['ppg', 'Puan'], ['gfpg', 'Atılan gol'], ['gapg', 'Yenilen gol'], ['shpg', 'Şut'], ['sotpg', 'İsabetli şut'], ['corpg', 'Korner']]
      .map(([k, label]) => ({ metric: k, label, aTeam: a, bTeam: b, aRank: rk[a], bRank: rk[b], a: A[k], b: B[k] }));
  },
});

dash.calc('liderler', {
  inputs: ['matches'],
  title: 'Lig liderleri',
  description: 'Seçili ligde her kategoride ilk 5 takım: en çok gol atan, en az gol yiyen, en çok gol yemeden biten maç, maç başına en çok şut, en çok korner, en çok kart (sarı + kırmızı).',
  fn: (matches) => {
    const P = FS.persp(FS.rows(matches, FS.league()));
    const st = Object.entries(P).map(([t, L]) => {
      const n = L.length || 1, s = (f) => L.reduce((a, g) => a + f(g), 0);
      return { team: t, gf: s((g) => g.gf), ga: s((g) => g.ga), cs: s((g) => (g.ga === 0 ? 1 : 0)), shpg: FS.r1(s((g) => g.sh) / n), corpg: FS.r1(s((g) => g.cor) / n), cardpg: FS.r1(s((g) => g.yc + g.rc) / n) };
    });
    const cats = [['gf', 'En golcü', 'gol', -1], ['ga', 'En sağlam defans', 'yenilen gol', 1], ['cs', 'Gol yemeden', 'maç', -1], ['shpg', 'En çok şut', 'şut / maç', -1], ['corpg', 'En çok korner', 'korner / maç', -1], ['cardpg', 'En sert', 'kart / maç', -1]];
    return cats.flatMap(([k, label, unit, dir]) => st.slice()
      .sort((x, y) => dir * (x[k] - y[k]) || x.team.localeCompare(y.team, 'tr'))
      .slice(0, 5)
      .map((r, i) => ({ key: k + '-' + (i + 1), cat: k, label, unit, pos: i + 1, team: r.team, value: r[k] })));
  },
});

dash.calc('ligler', {
  inputs: ['matches'],
  title: 'Liglerin karşılaştırması',
  description: 'Her lig için maç başına toplam gol, kart (sarı + kırmızı), korner ve şut; ev sahibi galibiyeti ve beraberlik yüzdesi.',
  fn: (matches) => {
    const by = d3.group(matches, (m) => m.league);
    return FS.LEAGUES.filter(([n]) => by.has(n)).map(([n, flag, short, tier]) => {
      const ms = by.get(n), N = ms.length, s = (f) => ms.reduce((a, m) => a + f(m), 0);
      return {
        league: n, flag, short: short + (tier === 2 ? ' (2)' : ''), matches: N,
        gpm: FS.r1(s((m) => +m.hg + +m.ag) / N), cardpm: FS.r1(s((m) => +m.hy + +m.ay + +m.hr + +m.ar) / N),
        corpm: FS.r1(s((m) => +m.hc + +m.ac) / N), shpm: FS.r1(s((m) => +m.hs + +m.as) / N),
        homewin: Math.round((s((m) => (+m.hg > +m.ag ? 1 : 0)) / N) * 100), draws: Math.round((s((m) => (+m.hg === +m.ag ? 1 : 0)) / N) * 100),
      };
    });
  },
});

dash.calc('surpriz', {
  inputs: ['matches', 'standings'],
  title: 'Haftanın sürprizleri',
  description: 'Seçili ligde verideki son 7 günde, bugünkü sıralamada en az 5 sıra aşağıdaki takımın kazandığı maçlar.',
  fn: (matches, standings) => {
    const ms = FS.rows(matches, FS.league());
    if (!ms.length) return [];
    const last = ms[ms.length - 1].date;
    const from = d3.utcFormat('%Y-%m-%d')(d3.utcDay.offset(new Date(last + 'T00:00:00Z'), -7));
    const rk = Object.fromEntries(standings.map((r) => [r.team, r.rank]));
    return ms.filter((m) => m.date > from && m.hg !== m.ag).map((m) => {
      const hw = m.hg > m.ag, w = hw ? m.home : m.away, l = hw ? m.away : m.home;
      return { key: m.home + ' - ' + m.away, date: m.date, winner: w, loser: l, home: m.home, away: m.away, hg: m.hg, ag: m.ag, wRank: rk[w], lRank: rk[l], gap: rk[w] - rk[l] };
    }).filter((r) => r.gap >= 5).sort((a, b) => b.gap - a.gap).slice(0, 6);
  },
});

// Futbol haftası salıdan pazartesiye (hafta sonu turu ve hafta içi maçları aynı haftada kalır)
FS.hafta = (off) => {
  const t = Date.parse(FS.trDay(Date.now()) + 'T12:00:00Z'), wd = new Date(t).getUTCDay(), from = t - ((wd + 5) % 7) * 864e5 + off * 7 * 864e5;
  const f = (x) => new Date(x).toISOString().slice(0, 10);
  return [f(from), f(from + 6 * 864e5)];
};
dash.calc('fikstur', {
  inputs: ['fixtures', 'matches', 'standings', 'skorlar'],
  title: 'Haftanın maçları',
  description: 'Seçili ligin bu haftaki (salı–pazartesi) ya da gelecek haftaki maçları: sıra, form, bahis oranları ve olasılıklar, gol / korner / kart beklentisi, maç tahmini; oynanan maçların skoru ve tahminin tutup tutmadığı.',
  fn: (fixtures, matches, standings, skorlar) => {
    const lg = FS.league(), [from, to] = FS.hafta(+dash.params().hafta || 0);
    const fx = FS.allFx(fixtures, skorlar).filter((f) => f.league === lg);
    const at = new Set(fx.map((f) => f.home + '|' + f.away));
    // Fikstür dosyasından düşmüş ama bu hafta oynanmış maçlar
    FS.rows(matches, lg).forEach((m) => {
      if (m.date < from || m.date > to || at.has(m.home + '|' + m.away)) return;
      fx.push({ league: lg, home: m.home, away: m.away, ts: Date.parse(m.date + 'T12:00:00Z'), day: m.date, clock: '' });
    });
    return FS.dayRows(fx, matches, FS.skorMap(skorlar), (f) => f.day >= from && f.day <= to)
      .map((r) => ({ ...r, date: r.day }))
      .sort((a, b) => a.ts - b.ts);
  },
});

// Maç tahmini (oran varsa en olası sonuç, yoksa form eğilimi) ve biten maçta tahminlerin tutup tutmadığı
FS.tahmin = (r) => {
  if (r.pH != null) { const m = Math.max(r.pH, r.pD, r.pA); return { k: r.pH === m ? '1' : r.pA === m ? '2' : 'X', p: m }; }
  return { k: r.lean === 'Ev sahibi' ? '1' : r.lean === 'Deplasman' ? '2' : 'X', p: null };
};
FS.tahminAd = (r, k) => (k === '1' ? r.home + ' kazanır' : k === '2' ? r.away + ' kazanır' : 'Beraberlik');
FS.verdicts = (r) => {
  if (r.state !== 'post' || r.hg == null || r.hg === '') return [];
  const h = (v) => v !== '' && v != null, d1 = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
  const hg = +r.hg, ag = +r.ag, res = hg > ag ? '1' : hg < ag ? '2' : 'X', t = FS.tahmin(r), out = [];
  out.push([t.k === res, 'Maç sonucu: ' + FS.tahminAd(r, t.k) + (t.p != null ? ` (%${t.p})` : ''), 'Sonuç ' + t.k]);
  const po = r.pO25 ?? r.o25;
  if (po != null) { const up = po >= 50; out.push([up === hg + ag > 2, (up ? '2.5 gol üst' : '2.5 gol alt') + ` (%${up ? po : 100 - po})`, up ? '2.5 gol üst' : '2.5 gol alt']); }
  if (r.btts != null) { const kg = r.btts >= 55; out.push([kg === (hg > 0 && ag > 0), 'KG ' + (kg ? 'var' : 'yok'), 'KG ' + (kg ? 'var' : 'yok')]); }
  if (r.xgT != null) out.push([Math.abs(hg + ag - r.xgT) <= 1, `Gol beklentisi ${d1(r.xgT)}, maçta ${hg + ag} gol`, `xG ${d1(r.xgT)}`]);
  if (h(r.hcor)) { const c = +r.hcor + +r.acor, up = (r.c95 ?? 0) >= 50 || r.xcT >= 10; out.push([up === c >= 10, `Korner ${up ? '10+' : '9 ve altı'} (beklenti ${d1(r.xcT)}, oldu ${c})`, `Korner ${up ? '10+' : '9-'}`]); }
  if (h(r.hyc)) { const k = +r.hyc + +r.ayc + +r.hrc + +r.arc, up = (r.k45 ?? 0) >= 50 || r.xkT >= 5; out.push([up === k >= 5, `Kart ${up ? '5+' : '4 ve altı'} (beklenti ${d1(r.xkT)}, oldu ${k})`, `Kart ${up ? '5+' : '4-'}`]); }
  return out;
};

dash.calc('macBilgi', {
  inputs: ['fikstur', 'matches', 'standings'],
  title: 'Seçili maç',
  description: 'Seçili fikstür maçı: iç saha / deplasman G-B-M karneleri, bu sezon aralarında oynanan maç ve gol beklentisi (bir takımın attığı ile rakibin yediği gol ortalamasının ortalaması).',
  fn: (fikstur, matches, standings) => {
    if (!fikstur.length) return [];
    const k = FS.pickFx(fikstur, standings), f = fikstur.find((x) => x.key === k);
    const ms = FS.rows(matches, FS.league()), H = FS.side(ms, f.home), A = FS.side(ms, f.away);
    const prev = ms.filter((m) => (m.home === f.home && m.away === f.away) || (m.home === f.away && m.away === f.home));
    const xH = FS.r1((H.gfpg + A.gapg) / 2), xA = FS.r1((A.gfpg + H.gapg) / 2);
    return [{
      ...f, key: f.key, home: f.home, away: f.away, homeRec: H.homeRec, awayRec: A.awayRec,
      h2h: prev.length ? prev.map((m) => `${m.home} ${m.hg}-${m.ag} ${m.away}`).join(', ') : 'yok',
      xgHome: xH, xgAway: xA, xgTotal: FS.r1(xH + xA),
    }];
  },
});

dash.calc('macKars', {
  inputs: ['macBilgi', 'matches'],
  title: 'Seçili maçın takım karşılaştırması',
  description: 'Seçili maçtaki iki takımın bu sezonki maç başına ortalamaları ve yüzdeleri: puan, galibiyet, gol, yenilen gol, gol yemediği maç, şut, isabetli şut, 2.5 gol üst, karşılıklı gol, korner, sarı ve kırmızı kart. better: hangi yönün iyi olduğu (yüksek, düşük ya da yok).',
  fn: (macBilgi, matches) => {
    const b = macBilgi[0];
    if (!b) return [];
    const P = FS.persp(FS.rows(matches, FS.league()));
    const st = (team) => {
      const L = P[team] || [], n = L.length || 1, s = (f) => L.reduce((x, g) => x + f(g), 0), pc = (f) => Math.round((100 * L.filter(f).length) / n);
      return {
        ppg: Math.round((s((g) => (g.gf > g.ga ? 3 : g.gf === g.ga ? 1 : 0)) / n) * 100) / 100, win: pc((g) => g.gf > g.ga),
        gf: FS.r1(s((g) => g.gf) / n), ga: FS.r1(s((g) => g.ga) / n), cs: pc((g) => g.ga === 0),
        sh: FS.r1(s((g) => g.sh) / n), sot: FS.r1(s((g) => g.sot) / n), o25: pc((g) => g.gf + g.ga > 2), btts: pc((g) => g.gf > 0 && g.ga > 0),
        cor: FS.r1(s((g) => g.cor) / n), yc: FS.r1(s((g) => g.yc) / n), rc: Math.round((s((g) => g.rc) / n) * 100) / 100,
      };
    };
    const h = st(b.home), a = st(b.away);
    return [
      ['Genel', 'ppg', '⭐ Puan / maç', 'up'], ['Genel', 'win', '🏆 Galibiyet %', 'up'],
      ['Gol', 'gf', '⚽ Attığı gol / maç', 'up'], ['Gol', 'ga', '🥅 Yediği gol / maç', 'down'], ['Gol', 'cs', '🧤 Gol yemediği maç %', 'up'], ['Gol', 'o25', '🔥 2.5 gol üst biten %', ''], ['Gol', 'btts', '🤝 KG var biten %', ''],
      ['Hücum', 'sh', '🎯 Şut / maç', 'up'], ['Hücum', 'sot', '🥊 İsabetli şut / maç', 'up'], ['Hücum', 'cor', '🚩 Korner / maç', 'up'],
      ['Disiplin', 'yc', '🟨 Sarı kart / maç', 'down'], ['Disiplin', 'rc', '🟥 Kırmızı kart / maç', 'down'],
    ].map(([grp, k, label, better]) => ({ grp, metric: k, label, home: h[k], away: a[k], better }));
  },
});

// Bugünün maçları (tüm ligler). Kaynaktaki saatler İngiltere saatidir; Türkiye saatine çevrilir.
Object.assign(window.FS, {
  trDay: (ts) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(ts),
  trTime(date, time) {
    const [y, m, d] = date.split('-').map(Number), [h, mi] = (time || '00:00').split(':').map(Number);
    const guess = Date.UTC(y, m - 1, d, h || 0, mi || 0);
    const lh = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: 'numeric', hourCycle: 'h23' }).format(guess);
    let off = (lh - (h || 0) + 24) % 24; if (off > 12) off -= 24;
    const ts = guess - off * 3600e3;
    return { ts, day: FS.trDay(ts), clock: new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ts) };
  },
});

FS.skorMap = (skorlar) => Object.fromEntries((skorlar || []).map((s) => [s.league + '|' + s.home + '|' + s.away, s]));
FS.skorOf = (map, f) => {
  const s = map[f.league + '|' + f.home + '|' + f.away];
  if (!s || (s.state !== 'in' && s.state !== 'post') || s.hg === '' || s.hg == null) return { hg: null, ag: null, state: s ? s.state : '', clock: '', scoreAt: s ? s.updated : '' };
  return { hg: +s.hg, ag: +s.ag, state: s.state, clock: s.clock, scoreAt: s.updated, ...Object.fromEntries(FS.LIVEK.map((k) => [k, s[k] ?? ''])) };
};
FS.LIVEK = ['hpos', 'apos', 'hsh', 'ash', 'hsot', 'asot', 'hcor', 'acor', 'hfl', 'afl', 'hyc', 'ayc', 'hrc', 'arc', 'olay', 'lh', 'ld', 'la', 'lline', 'lov', 'lun'];

// Fikstür dosyasında olmayan ama ESPN'de görünen maçları (yarın, 2 gün sonra) oranlarıyla ekler
FS.allFx = (fixtures, skorlar) => {
  const fx = fixtures.map((f) => ({ ...f, ...FS.trTime(f.date, f.time) }));
  const at = new Map(fx.map((f) => [f.league + '|' + f.home + '|' + f.away, f]));
  (skorlar || []).forEach((s) => {
    if (!s.kickoff || s.state === 'ert') return;
    const k = s.league + '|' + s.home + '|' + s.away, old = at.get(k);
    const odds = { oh: s.oh || '', od: s.od || '', oa: s.oa || '', o25: s.o25 || '', u25: s.u25 || '' };
    if (old) { if (!(+old.oh > 0) && +odds.oh > 0) Object.assign(old, odds, { oddsSrc: 'espn' }); return; }
    const ts = Date.parse(s.kickoff);
    if (!(ts > 0)) return;
    const f = { league: s.league, home: s.home, away: s.away, hlg: s.hlg || '', alg: s.alg || '', ...odds, oddsSrc: 'espn', ts, day: FS.trDay(ts), clock: new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ts) };
    at.set(k, f); fx.push(f);
  });
  return fx;
};
// Canlı maç: dakika, o anki oranlardan olasılıklar ve istatistiklere göre o anki fikirler
FS.dk = (c) => { if (/HT|Devre/i.test(c || '')) return 45; const n = String(c || '').match(/\d+/g); return n ? n.reduce((a, b) => a + +b, 0) : 0; };
FS.canli = (p, s) => {
  if (s.state !== 'in') return {};
  const N = (v) => (v === '' || v == null ? 0 : +v), d1 = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
  const m = Math.max(1, FS.dk(s.clock)), hg = s.hg ?? 0, ag = s.ag ?? 0;
  const lh = +s.lh, ld = +s.ld, la = +s.la, hasL = lh > 0 && ld > 0 && la > 0, t = hasL ? 1 / lh + 1 / ld + 1 / la : 1;
  const lpH = hasL ? Math.round(100 / lh / t) : null, lpA = hasL ? Math.round(100 / la / t) : null, lpD = hasL ? 100 - lpH - lpA : null;
  const lo = +s.lov, lu = +s.lun, hasO = lo > 0 && lu > 0, lpO = hasO ? Math.round(100 / lo / (1 / lo + 1 / lu)) : null;
  const sh = [N(s.hsh), N(s.ash)], sot = [N(s.hsot), N(s.asot)], cor = [N(s.hcor), N(s.acor)], yc = [N(s.hyc), N(s.ayc)], rc = [N(s.hrc), N(s.arc)], fl = [N(s.hfl), N(s.afl)], pos = [N(s.hpos), N(s.apos)];
  const name = [p.home, p.away], F = [], proj = (v) => (v / m) * 90, mix = (v, e) => v + Math.max(0, 90 - m) * (e ? 0.5 * (v / m) + 0.5 * (e / 90) : v / m);
  const dom = sh[0] - sh[1] + 2 * (sot[0] - sot[1]) + 0.5 * (cor[0] - cor[1]);
  const lead = hg > ag ? 0 : ag > hg ? 1 : -1, fav = p.pH == null ? -1 : p.pH >= p.pA ? 0 : 1;
  if (rc[0] !== rc[1]) { const w = rc[0] > rc[1] ? 0 : 1; F.push(`🟥 ${name[w]} eksik oynuyor; ${name[1 - w]} sayısal üstünlükte, baskı ve gol ihtimali ondan yana.`); }
  if (m >= 12 && Math.abs(dom) >= 5) {
    const w = dom > 0 ? 0 : 1;
    F.push(`💪 ${name[w]} baskılı: şut ${sh[w]}-${sh[1 - w]}, isabetli ${sot[w]}-${sot[1 - w]}, korner ${cor[w]}-${cor[1 - w]}.` + (lead === 1 - w ? ' Geride ama oyunu o kontrol ediyor; gol yakın olabilir.' : lead === -1 ? ' Golü bulan taraf o olabilir.' : ' Önde ve üstün; skoru koruması beklenir.'));
  } else if (m >= 20) F.push(`⚖️ Oyun dengeli: şut ${sh[0]}-${sh[1]}, isabetli ${sot[0]}-${sot[1]}.`);
  if (fav >= 0 && lead !== fav && m >= 10) {
    const lp = hasL ? (fav === 0 ? lpH : lpA) : null;
    F.push(`⚠️ Favori ${name[fav]} ${lead === -1 ? 'berabere' : 'geride'}` + (lp != null ? `; kazanma şansı maç öncesi %${fav === 0 ? p.pH : p.pA}, şimdi %${lp}.` : '.'));
  } else if (hasL && p.pH != null) {
    const d0 = lpH - p.pH, d2 = lpA - p.pA, w = Math.abs(d0) >= Math.abs(d2) ? 0 : 1, dd = w === 0 ? d0 : d2;
    if (Math.abs(dd) >= 15) F.push(`📉 Oranlar ${name[w]} ${dd > 0 ? 'lehine' : 'aleyhine'} döndü: kazanma şansı %${w === 0 ? p.pH : p.pA} → %${w === 0 ? lpH : lpA}.`);
  }
  const sotT = sot[0] + sot[1];
  if (m >= 15) {
    if (proj(sh[0] + sh[1]) >= 26 && sotT >= m / 12) F.push(`🔥 Tempo yüksek: bu gidişle ~${Math.round(proj(sh[0] + sh[1]))} şut; yeni gol ihtimali yüksek.`);
    else if (m >= 30 && sotT <= 1) F.push(`🧊 Net pozisyon çok az (isabetli şut ${sotT}); skor değişmeyebilir, alt eğilimi.`);
  }
  if (hasO) F.push(`📊 Canlı piyasa: toplam ${String(s.lline).replace('.', ',')} gol üstü için olasılık %${lpO}.` + (hg + ag >= 3 ? ' 2.5 gol üst zaten tuttu.' : ''));
  if (m >= 15) {
    const c = cor[0] + cor[1], cp = mix(c, p.xcT);
    F.push(`🚩 Korner: şu an ${c}, bu gidişle ~${d1(cp)}` + (p.xcT ? ` (maç öncesi beklenti ${d1(p.xcT)})` : '') + (cp >= 11 ? '; 10+ korner yolunda.' : cp <= 7 ? '; korner az gelir.' : '.'));
    const k = yc[0] + yc[1] + rc[0] + rc[1], kp = mix(k, p.xkT), f = fl[0] + fl[1];
    if (kp >= 5 || proj(f) >= 28) F.push(`🟨 Sert maç: ${k} kart, ${f} faul; bu gidişle ~${d1(kp)} kart, 5+ kart muhtemel.`);
    else if (m >= 30 && kp <= 3) F.push(`🕊️ Sakin maç: ${k} kart; bu gidişle ~${d1(kp)} kart` + (p.xkT ? ` (beklenti ${d1(p.xkT)})` : '') + '.');
  }
  if (lead >= 0 && pos[lead] && pos[lead] < 42 && m >= 20) F.push(`🛡️ ${name[lead]} önde ama topu rakibe bırakmış (%${Math.round(pos[lead])}); ${name[1 - lead]} baskıyı sürdürecek.`);
  if (!F.length) F.push('⏳ Maç yeni başladı; fikir için birkaç dakika veri birikmesi gerekiyor.');
  return { dk: m, lpH, lpD, lpA, lpO, fikir: F.join('|') };
};
FS.dayOf = (off) => FS.trDay(Date.now() + off * 864e5);
// Takım başına maç başı korner ve kart ortalamaları (kendisi ve rakibi), 10+ korner ve 5+ kart görülen maç sayısı
FS.cc0 = { n: 0, cf: 0, ca: 0, kf: 0, ka: 0, c10: 0, k5: 0 };
FS.cc = (ms) => {
  const t = {};
  const add = (k, cf, ca, kf, ka) => { const o = t[k] || (t[k] = { ...FS.cc0 }); o.n++; o.cf += cf; o.ca += ca; o.kf += kf; o.ka += ka; if (cf + ca >= 10) o.c10++; if (kf + ka >= 5) o.k5++; };
  ms.forEach((m) => { const kh = m.hy + m.hr, ka = m.ay + m.ar; add(m.home, m.hc, m.ac, kh, ka); add(m.away, m.ac, m.hc, ka, kh); });
  Object.values(t).forEach((o) => { ['cf', 'ca', 'kf', 'ka'].forEach((k) => { o[k] /= o.n; }); });
  return t;
};
// Bir günün tüm maçları: sıra, form, oranlardan olasılıklar, gol beklentisi, skor
FS.dayRows = (fx, matches, sm, day) => {
    const cache = {};
    const rate = (L, fn) => (L.length ? (100 * L.filter(fn).length) / L.length : null);
    const avg = (a, b) => (a == null || b == null ? null : Math.round((a + b) / 2));
    const pick = typeof day === 'function' ? day : (f) => f.day === day;
    const rows = fx.filter(pick).map((f) => {
      // Avrupa kupasında her takımın istatistiği kendi yerli liginden gelir; yerli ligi takip edilmiyorsa ortalama değerler kullanılır
      const lgd = (n) => { if (!n) return { ms: [], st: [], P: {}, C: {} }; if (!cache[n]) { const ms = FS.rows(matches, n); cache[n] = { ms, st: FS.table(ms, 'genel'), P: FS.persp(ms), C: FS.cc(ms) }; } return cache[n]; };
      const cup = FS.CUPS.has(f.league), DH = lgd(cup ? f.hlg : f.league), DA = lgd(cup ? f.alg : f.league);
      const { ms, st } = DH;
      day = f.day;
      const hr = DH.st.find((r) => r.team === f.home), ar = DA.st.find((r) => r.team === f.away);
      const dflt = (o) => (o.p ? o : { ...o, ppg: 1.4, gfpg: 1.35, gapg: 1.35, homeRec: '—', awayRec: '—' });
      const H = dflt(FS.side(DH.ms, f.home)), A = dflt(FS.side(DA.ms, f.away)), PH = DH.P[f.home] || [], PA = DA.P[f.away] || [];
      const xH = FS.r1((H.gfpg + A.gapg) / 2), xA = FS.r1((A.gfpg + H.gapg) / 2);
      // Fikstürde oran yoksa (ör. dün biten maç) sezon dosyasındaki maç öncesi ortalama oranlar kullanılır
      const t00 = Date.parse(f.day + 'T12:00:00Z'), mo = !(+f.oh > 0) && !cup ? ms.find((x) => x.home === f.home && x.away === f.away && +x.oh > 0 && Math.abs(Date.parse(x.date + 'T12:00:00Z') - t00) <= 2 * 864e5) : null;
      const OD = mo || f, oh = +OD.oh, od = +OD.od, oa = +OD.oa, ov = +OD.o25, un = +OD.u25;
      const has = oh > 0 && od > 0 && oa > 0, s = has ? 1 / oh + 1 / od + 1 / oa : 1;
      const hasO = ov > 0 && un > 0, so = hasO ? 1 / ov + 1 / un : 1;
      const pH = has ? Math.round(100 / oh / s) : null, pA = has ? Math.round(100 / oa / s) : null, pD = has ? 100 - pH - pA : null;
      const pO25 = hasO ? Math.round(100 / ov / so) : null;
      const o25 = avg(rate(PH, (g) => g.gf + g.ga > 2), rate(PA, (g) => g.gf + g.ga > 2));
      const btts = avg(rate(PH, (g) => g.gf > 0 && g.ga > 0), rate(PA, (g) => g.gf > 0 && g.ga > 0));
      const L = FS.LEAGUES.find(([n]) => n === f.league) || [f.league, '⚽', f.league];
      const res = FS.skorOf(sm, f);
      if (res.state !== 'in' && res.state !== 'post') {
        // ESPN'de yoksa (4 günden eski) sonucu ve istatistiği sezon maçlarından al
        const t0 = Date.parse(f.day + 'T12:00:00Z'), m = !cup && ms.find((x) => x.home === f.home && x.away === f.away && Math.abs(Date.parse(x.date + 'T12:00:00Z') - t0) <= 2 * 864e5);
        if (m) Object.assign(res, { state: 'post', clock: '', hg: m.hg, ag: m.ag, hsh: m.hs, ash: m.as, hsot: m.hst, asot: m.ast, hcor: m.hc, acor: m.ac, hyc: m.hy, ayc: m.ay, hrc: m.hr, arc: m.ar, hpos: '', apos: '', hfl: '', afl: '', olay: '' });
      }
      if (res.state === 'post') {
        const out = res.hg > res.ag ? '1' : res.hg < res.ag ? '2' : 'X';
        const fav = has ? (pH >= pA && pH >= pD ? '1' : pA >= pD ? '2' : 'X') : null;
        res.favHit = fav ? (fav === out ? 'evet' : 'hayır') : '';
        res.overHit = res.hg + res.ag > 2 ? 'evet' : 'hayır';
      } else { res.favHit = ''; res.overHit = ''; }
      const cH = DH.C[f.home] || FS.cc0, cA = DA.C[f.away] || FS.cc0, pr = (o, k) => (o.n ? Math.round((100 * o[k]) / o.n) : null);
      const xcH = FS.r1((cH.cf + cA.ca) / 2), xcA = FS.r1((cA.cf + cH.ca) / 2), xkH0 = (cH.kf + cA.ka) / 2, xkA0 = (cA.kf + cH.ka) / 2;
      // Hakem biliniyorsa (football-data fikstürü) kart beklentisi takım ortalamasıyla hakemin maç başı kart ortalamasının ortası olur
      const RF = f.ref ? FS.refMap(matches)[f.ref] : null, refK = RF && RF.n >= 3 ? RF.k / RF.n : null;
      const kSc = refK != null && xkH0 + xkA0 > 0 ? (0.5 * (xkH0 + xkA0) + 0.5 * refK) / (xkH0 + xkA0) : 1;
      const xkH = FS.r1(xkH0 * kSc), xkA = FS.r1(xkA0 * kSc);
      const c95 = avg(pr(cH, 'c10'), pr(cA, 'c10')), k45 = avg(pr(cH, 'k5'), pr(cA, 'k5'));
      const xgT = FS.r1(xH + xA), tags = [];
      let score = (L[3] === 2 ? 0 : 2) + (f.league === 'Süper Lig (Türkiye)' ? 3 : 0) + (cup ? (f.league === 'Şampiyonlar Ligi' ? 5 : 3) + (f.hlg === 'Süper Lig (Türkiye)' || f.alg === 'Süper Lig (Türkiye)' ? 3 : 0) : 0);
      if (has && Math.max(pH, pA) >= 55) { tags.push('Net favori: ' + (pH > pA ? f.home : f.away)); score += 2; }
      if ((pO25 != null && pO25 >= 58) || (pO25 == null && o25 >= 65 && xgT >= 3)) { tags.push('2.5 gol üst adayı (3+ gol)'); score += 2; }
      if (pO25 != null && pO25 <= 45 && o25 != null && o25 <= 50) { tags.push('2.5 gol alt adayı (en çok 2 gol)'); score += 1; }
      if (cup) tags.push(f.hlg && f.alg ? 'Kupa maçı' : 'Kupa maçı · bir takım için ortalama veri');
      if (btts != null && btts >= 65) tags.push('KG var eğilimi (iki takım da gol atar)');
      if (!cup && hr && ar && hr.rank <= 6 && ar.rank <= 6) { tags.push('Üst sıra maçı'); score += 3; }
      if (!cup && hr && ar && st.length - Math.max(hr.rank, ar.rank) < 3 && Math.min(hr.rank, ar.rank) > st.length - 6) { tags.push('Düşme hattı'); score += 1; }
      return {
        key: f.home + ' - ' + f.away, league: f.league, flag: L[1], short: L[2] + (L[3] === 2 ? ' (2)' : ''), day, time: f.clock, ts: f.ts,
        home: f.home, away: f.away, hRank: hr ? hr.rank : null, aRank: ar ? ar.rank : null, teams: st.length,
        hForm: hr ? hr.form : '', aForm: ar ? ar.form : '', cup, hlg: f.hlg || '', alg: f.alg || '', hTeams: DH.st.length, aTeams: DA.st.length, homeRec: H.homeRec, awayRec: A.awayRec,
        pH, pD, pA, pO25, ov: hasO ? ov : null, un: hasO ? un : null, oh: has ? oh : null, od: has ? od : null, oa: has ? oa : null, oddsSrc: f.oddsSrc || '', xgH: xH, xgA: xA, xgT, o25, btts, xcH, xcA, xcT: FS.r1(xcH + xcA), c95, xkH, xkA, xkT: FS.r1(xkH + xkA), k45, ref: f.ref || '', refN: RF ? RF.n : 0, refK: refK != null ? FS.r1(refK) : null, xkT0: FS.r1(xkH0 + xkA0), lean: FS.lean(H, A), tags: tags.join('|'), score, ...res, ...FS.canli({ home: f.home, away: f.away, pH, pA, xcT: FS.r1(xcH + xcA), xkT: FS.r1(xkH + xkA) }, res),
      };
    });
    return rows;
};

dash.calc('bugun', {
  inputs: ['fixtures', 'matches', 'skorlar'],
  title: 'Günün maçları',
  description: 'Seçilen gün (bugün, yarın ya da 2 gün sonra; Türkiye saatiyle) tüm liglerde oynanacak maçlar: iki takımın sırası ve formu, bahis oranlarından hesaplanan 1/X/2 ve 2.5 gol üst olasılığı, gol beklentisi, iki takımın bu sezonki maçlarında 2.5 gol üst ve karşılıklı gol oranlarının ortalaması; başlamış maçların skoru ve biten maçlarda favorinin kazanıp kazanmadığı.',
  fn: (fixtures, matches, skorlar) => {
    const off = Math.max(0, Math.min(2, +dash.params().gun || 0)), dy = FS.dayOf(-1), d2 = FS.dayOf(2), tum = dash.params().gun === 't';
    // Tümü: dünün biten maçları + bugün, yarın ve 2 gün sonra
    const rows = FS.dayRows(FS.allFx(fixtures, skorlar), matches, FS.skorMap(skorlar), tum ? (f) => f.day >= dy && f.day <= d2 : FS.dayOf(off)).filter((r) => !tum || r.day !== dy || r.state === 'post');
    const k = dash.params().bugunsira || 'saat';
    const by = {
      saat: (a, b) => a.ts - b.ts,
      onem: (a, b) => b.score - a.score || a.ts - b.ts,
      ust: (a, b) => (b.pO25 ?? b.o25 ?? 0) - (a.pO25 ?? a.o25 ?? 0) || a.ts - b.ts,
      fav: (a, b) => Math.max(b.pH ?? 0, b.pA ?? 0) - Math.max(a.pH ?? 0, a.pA ?? 0) || a.ts - b.ts,
    };
    return rows.sort(by[k] || by.saat);
  },
});

dash.calc('favoriler', {
  inputs: ['fixtures', 'matches', 'skorlar'],
  title: 'Favoriler',
  description: 'Bugün, yarın ve 2 gün sonra oynanacak tüm maçlar: bahis oranlarından kazanma favorisi ve olasılığı, 2.5 gol üst olasılığı ve gol beklentisi, iki takımın bu sezonki korner ve kart ortalamalarından beklenen korner ve kart sayısı ile 10+ korner ve 5+ kart görülen maç oranı. Favoriler bölümü bunları Kazanır, Gol, Korner ve Kart başlıklarında sıralar.',
  fn: (fixtures, matches, skorlar) => {
    const fx = FS.allFx(fixtures, skorlar), sm = FS.skorMap(skorlar), out = [];
    [0, 1, 2].forEach((off) => {
      const day = FS.dayOf(off);
      FS.dayRows(fx, matches, sm, day).forEach((r) => {
        const has = r.pH != null, h = has && r.pH >= r.pA, done = r.state === 'post';
        out.push({
          off, day, key: r.key, league: r.league, flag: r.flag, short: r.short, time: r.time, ts: r.ts,
          home: r.home, away: r.away, hRank: r.hRank, aRank: r.aRank, hForm: r.hForm, aForm: r.aForm, hg: r.hg, ag: r.ag, state: r.state, clock: r.clock,
          fav: has ? (h ? r.home : r.away) : '', opp: has ? (h ? r.away : r.home) : '', side: has ? (h ? 'ev' : 'dep') : '', favP: has ? Math.max(r.pH, r.pA) : null,
          odds: has ? (h ? r.oh : r.oa) : null, favRank: h ? r.hRank : r.aRank, oppRank: h ? r.aRank : r.hRank, favForm: h ? r.hForm : r.aForm,
          pO25: r.pO25, o25: r.o25, btts: r.btts, xgH: r.xgH, xgA: r.xgA, xgT: r.xgT,
          xcH: r.xcH, xcA: r.xcA, xcT: r.xcT, c95: r.c95, xkH: r.xkH, xkA: r.xkA, xkT: r.xkT, k45: r.k45,
          favHit: done && has ? ((h ? r.hg > r.ag : r.ag > r.hg) ? 'evet' : 'hayır') : '',
          overHit: done ? (r.hg + r.ag > 2 ? 'evet' : 'hayır') : '',
          ...Object.fromEntries(FS.LIVEK.map((k) => [k, r[k] ?? ''])),
        });
      });
    });
    return out.sort((a, b) => a.off - b.off || a.ts - b.ts);
  },
});

dash.calc('detay', {
  inputs: ['fixtures', 'matches', 'skorlar'],
  title: 'Seçilen maç',
  description: 'Tıklanan maçın (bugün, yarın ya da 2 gün sonra) tüm bilgileri: maç öncesi olasılıklar, gol, korner ve kart beklentisi; oynanıyorsa ya da bittiyse ESPN istatistikleri, goller ve kartlar.',
  fn: (fixtures, matches, skorlar) => {
    const k = dash.params().detay || '', i = k.indexOf('|');
    if (i < 0) return [];
    const league = k.slice(0, i), key = k.slice(i + 1);
    const fx = FS.allFx(fixtures, skorlar).filter((f) => f.league === league && f.home + ' - ' + f.away === key);
    return fx.length ? FS.dayRows(fx, matches, FS.skorMap(skorlar), fx[0].day) : [];
  },
});

dash.calc('canli', {
  inputs: ['fixtures', 'matches', 'skorlar'],
  title: 'Canlı maçlar',
  description: 'Şu an oynanan maçlar (skor, dakika, ESPN istatistikleri, o anki oranlar ve bunlardan çıkan olasılıklar, istatistiklere göre o anki fikirler) ile önümüzdeki 3 saatte başlayacak maçlar.',
  fn: (fixtures, matches, skorlar) => {
    const fx = FS.allFx(fixtures, skorlar), sm = FS.skorMap(skorlar), now = Date.now(), out = [];
    [-1, 0].forEach((off) => FS.dayRows(fx, matches, sm, FS.dayOf(off)).forEach((r) => {
      if (r.state === 'in') out.push({ ...r, grp: 'canli' });
      else if (r.state !== 'post' && r.state !== 'ert' && r.ts > now - 15 * 60e3 && r.ts < now + 3 * 3600e3) out.push({ ...r, grp: 'yakin' });
    }));
    return out.sort((a, b) => (a.grp === b.grp ? (a.grp === 'canli' ? b.dk - a.dk || a.ts - b.ts : a.ts - b.ts) : a.grp === 'canli' ? -1 : 1));
  },
});

// Basketbol (NBA): seçilen günün maçları, oranlardan olasılıklar, maç öncesi fikirler, canlı gidişat ve biten maçta tahmin karnesi
FS.bkMin = (r) => {
  const p = +r.period || 0, m = String(r.dclock || '').split(':'), left = (+m[0] || 0) + (+m[1] || 0) / 60;
  if (!p) return 0;
  return p <= 4 ? (p - 1) * 12 + (12 - left) : 48 + (p - 5) * 5 + (5 - left);
};
dash.calc('basket', {
  inputs: ['nba'],
  title: 'Basketbol maçları (NBA)',
  description: 'Seçilen günün (dün, bugün, yarın, 2 gün sonra; Türkiye saatiyle) NBA maçları: skor, çeyrekler, rekorlar, kazanma olasılığı (oranlardan), handikap, toplam sayı barajı, sezon ortalamalarına göre beklenen toplam, canlı maçta bu gidişle toplam, maç öncesi ve şu anki fikirler, biten maçta tahminlerin tutup tutmadığı.',
  fn: (rows) => {
    const off = Math.max(-1, Math.min(2, +dash.params().bgun || 0)), day = FS.dayOf(off), d1 = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
    return (rows || []).filter((r) => r.day === day).map((r) => {
      const oh = +r.oh, oa = +r.oa, has = oh > 0 && oa > 0, s = has ? 1 / oh + 1 / oa : 1;
      const pH = has ? Math.round(100 / oh / s) : null, pA = has ? 100 - pH : null;
      const sp = r.spread === '' ? null : +r.spread, line = r.total === '' ? null : +r.total;
      const exp = +r.hppg > 0 && +r.appg > 0 ? +r.hppg + +r.appg : null;
      const fav = pH == null ? (sp == null ? null : sp <= 0 ? 'h' : 'a') : pH >= pA ? 'h' : 'a';
      const favName = fav === 'h' ? r.home : fav === 'a' ? r.away : '';
      const ou = line == null ? null : exp != null ? (exp >= line ? 'üst' : 'alt') : null;
      const hs = +r.hs || 0, as = +r.as || 0, tot = hs + as, started = r.state === 'in' || r.state === 'post';
      const min = r.state === 'in' ? FS.bkMin(r) : r.state === 'post' ? Math.max(48, FS.bkMin(r)) : 0;
      const proj = r.state === 'in' && min >= 3 ? tot + Math.max(0, 48 - min) * (line ? 0.5 * (tot / min) + 0.5 * (line / 48) : tot / min) : null;
      const pre = [], now = [], vd = [];
      const lead = hs > as ? 'h' : as > hs ? 'a' : '';
      const favOk = started && fav ? lead === fav : null;
      pre.push([`🎯 Favori: ${favName || '—'}` + (pH != null ? ` (%${fav === 'h' ? pH : pA}); oranlar ev ${oh.toFixed(2).replace('.', ',')} · dep ${oa.toFixed(2).replace('.', ',')}.` : '.'), favOk]);
      if (sp != null) {
        const hc = hs + sp - as;
        pre.push([`➖ Handikap: ${sp <= 0 ? r.home : r.away} ${String(-Math.abs(sp)).replace('.', ',')} (${Math.abs(sp) <= 3 ? 'başa baş maç' : Math.abs(sp) >= 9 ? 'net fark bekleniyor' : 'orta fark bekleniyor'}).`, started && hc !== 0 ? (sp <= 0 ? hc > 0 : hc < 0) : null]);
        if (r.state === 'post') vd.push([sp <= 0 ? hc > 0 : hc < 0, `Handikap ${sp <= 0 ? r.home : r.away} ${String(-Math.abs(sp)).replace('.', ',')}`]);
      }
      if (line != null) {
        pre.push([`🏀 Toplam sayı barajı ${d1(line)}` + (exp != null ? `; iki takımın sezon ortalaması toplamı ${d1(exp)} → ${ou} eğilimi.` : '.'), started && ou && proj != null ? (ou === 'üst' ? proj > line : proj < line) : r.state === 'post' && ou ? (ou === 'üst' ? tot > line : tot < line) : null]);
        if (r.state === 'post' && ou) vd.push([ou === 'üst' ? tot > line : tot < line, `Toplam ${ou} (${d1(line)}, oldu ${tot})`]);
      }
      // Sakat / eksik oyuncular; ⭐ takımın sezon lideri (sayı, ribaund ya da asist)
      const injOf = (txt, ldr) => String(txt || '').split('|').filter(Boolean).map((x) => { const [name, pos, status, what, ret] = x.split('~'); const last = String(name).split(' ').slice(-1)[0]; return { name, pos, status, what, ret: ret ? ret.split('-').reverse().join('.') : '', star: !!last && String(ldr || '').includes(last), out: /oynamıyor|büyük/.test(status) }; });
      const inj = { h: injOf(r.hinj, r.hldr), a: injOf(r.ainj, r.aldr) };
      [['h', r.home], ['a', r.away]].forEach(([k, n]) => {
        const out = inj[k].filter((x) => x.out), stars = inj[k].filter((x) => x.star && x.out), dbt = inj[k].filter((x) => !x.out && x.star);
        if (stars.length) pre.push([`🩹 ${n}: önemli oyuncu yok, ${stars.map((x) => x.name).join(', ')}; takımın sayı üretimi düşebilir, rakip lehine.`, null]);
        else if (out.length >= 3) pre.push([`🩹 ${n}: ${out.length} oyuncu oynamıyor; rotasyon kısa, yorgunluk olabilir.`, null]);
        if (dbt.length) pre.push([`❓ ${n}: ${dbt.map((x) => x.name).join(', ')} şüpheli; maç saatine kadar netleşir.`, null]);
      });
      if (r.hrec2 || r.arec2) pre.push([`🏠 ${r.home} evinde ${r.hrec2 || '—'}, ${r.away} deplasmanda ${r.arec2 || '—'}; genel ${r.hrec || '—'} / ${r.arec || '—'}.`, null]);
      if (r.state === 'post' && fav) vd.unshift([lead === fav, `Favori ${favName} kazanır`]);
      if (r.state === 'in') {
        const diff = Math.abs(hs - as), q = +r.period;
        if (fav && lead && lead !== fav) now.push(`⚠️ Favori ${favName} ${diff} sayı geride (${q <= 4 ? q + '. çeyrek' : 'uzatma'}).`);
        else if (lead) now.push(`💪 ${lead === 'h' ? r.home : r.away} ${diff} sayı önde.`);
        else now.push('⚖️ Skor eşit.');
        if (proj != null) now.push(`📈 Bu gidişle toplam ~${Math.round(proj)} sayı` + (line != null ? ` (baraj ${d1(line)}) → ${proj > line + 2 ? 'üst' : proj < line - 2 ? 'alt' : 'baraja yakın'}.` : '.'));
        if (q >= 4 && diff >= 15) now.push('🧹 Fark açıldı; son çeyrekte yedekler oynayabilir, tempo düşebilir.');
        if (q >= 4 && diff <= 5) now.push('🔥 Son çeyrekte fark 5 sayı ya da az: çekişmeli bitiş, faul oyunu ve serbest atışlar toplamı artırabilir.');
        if (+r.h3p && +r.a3p && Math.abs(+r.h3p - +r.a3p) >= 12) now.push(`🎯 Üçlük isabeti ${r.hab} %${r.h3p} – ${r.aab} %${r.a3p}; fark oradan geliyor.`);
      }
      return { ...r, inj, pH, pA, sp, line, exp, fav, favName, ou, min, proj, hs: started ? hs : null, as: started ? as : null, pre, now, vd, ts: Date.parse(r.kickoff), time: new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(Date.parse(r.kickoff)) };
    }).sort((a, b) => (a.state === 'in') === (b.state === 'in') ? a.ts - b.ts : a.state === 'in' ? -1 : 1);
  },
});

// Tüm oranlar: 1/X/2 ve toplam gol 2.5 bahis şirketinden (ESPN), diğerleri gol/korner/kart beklentisinden (Poisson) hesaplanan tahmini oranlar
FS.poisGE = (lam, k) => { if (!(lam > 0)) return null; let p = Math.exp(-lam), c = p; for (let i = 1; i < k; i++) { p *= lam / i; c += p; } return 1 - c; };
FS.oranlar = (r) => {
  const G = [], cl = (p) => Math.min(0.97, Math.max(0.03, p)), odd = (p) => (p == null ? null : 1 / cl(p)), pc = (p) => (p == null ? null : Math.round(100 * cl(p)));
  const row = (ad, p, src, a, b, real) => ({ ad, src, a: a || 'Üst', b: b || 'Alt', pa: pc(p), pb: p == null ? null : 100 - pc(p), oa: real ? real[0] : odd(p), ob: real ? real[1] : p == null ? null : odd(1 - p) });
  if (r.pH != null) {
    const h = r.pH / 100, d = r.pD / 100, a = r.pA / 100;
    G.push({ hd: '🏆 Maç sonucu', note: 'bahis şirketi', rows: [
      { ad: '1 · X · 2', src: 'gercek', tri: [['1', r.oh, r.pH], ['X', r.od, r.pD], ['2', r.oa, r.pA]] },
      { ad: 'Çifte şans', src: 'hesap', tri: [['1X', odd(h + d), pc(h + d)], ['X2', odd(d + a), pc(d + a)], ['12', odd(h + a), pc(h + a)]] },
    ] });
  }
  // Toplam gol: bahis oranındaki 2.5 üst olasılığına uyan gol ortalaması bulunur, diğer baremler ondan hesaplanır
  let lam = r.xgT > 0 ? +r.xgT : null;
  if (r.pO25 != null) { let lo = 0.2, hi = 7; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (FS.poisGE(m, 3) < r.pO25 / 100) lo = m; else hi = m; } lam = (lo + hi) / 2; }
  if (lam) {
    const rows = [0.5, 1.5, 2.5, 3.5, 4.5].map((l) => (l === 2.5 && r.ov ? row(`Toplam gol ${String(l).replace('.', ',')}`, r.pO25 / 100, 'gercek', 0, 0, [r.ov, r.un]) : row(`Toplam gol ${String(l).replace('.', ',')}`, FS.poisGE(lam, Math.ceil(l)), 'tahmini')));
    const sh = r.xgT > 0 ? lam / r.xgT : 1, gh = (+r.xgH || 0) * sh, ga = (+r.xgA || 0) * sh;
    if (gh > 0 && ga > 0) {
      const pk = (1 - Math.exp(-gh)) * (1 - Math.exp(-ga)), pb = r.btts != null ? (pk + r.btts / 100) / 2 : pk;
      rows.push(row('KG (karşılıklı gol)', pb, 'tahmini', 'Var', 'Yok'));
      rows.push(row(`${r.home} 0,5 gol`, FS.poisGE(gh, 1), 'tahmini'), row(`${r.away} 0,5 gol`, FS.poisGE(ga, 1), 'tahmini'));
      rows.push(row(`${r.home} 1,5 gol`, FS.poisGE(gh, 2), 'tahmini'), row(`${r.away} 1,5 gol`, FS.poisGE(ga, 2), 'tahmini'));
    }
    G.push({ hd: '⚽ Gol', note: r.ov ? '2,5 bahis şirketi, diğerleri tahmini' : 'tahmini', rows });
  }
  if (r.xcT > 0) G.push({ hd: '🚩 Korner', note: 'tahmini', rows: [
    ...[7.5, 8.5, 9.5, 10.5, 11.5].map((l) => row(`Toplam korner ${String(l).replace('.', ',')}`, FS.poisGE(+r.xcT, Math.ceil(l)), 'tahmini')),
    row(`${r.home} 4,5 korner`, FS.poisGE(+r.xcH, 5), 'tahmini'), row(`${r.away} 4,5 korner`, FS.poisGE(+r.xcA, 5), 'tahmini'),
  ] });
  if (r.xkT > 0) G.push({ hd: '🟨 Kart', note: 'tahmini', rows: [
    ...[2.5, 3.5, 4.5, 5.5, 6.5].map((l) => row(`Toplam kart ${String(l).replace('.', ',')}`, FS.poisGE(+r.xkT, Math.ceil(l)), 'tahmini')),
    row(`${r.home} 1,5 kart`, FS.poisGE(+r.xkH, 2), 'tahmini'), row(`${r.away} 1,5 kart`, FS.poisGE(+r.xkA, 2), 'tahmini'),
  ] });
  return G;
};

// Eksik oyuncular ve etkisi: eksik.csv (Premier League sakat/cezalı listesi, düzenli oyuncular, açıklanan ilk 11) + sayfanın canlı ilk 11 kontrolü
FS.SLUG = { 'Süper Lig (Türkiye)': 'tur.1', 'Premier League (İngiltere)': 'eng.1', 'Championship (İngiltere 2)': 'eng.2', 'La Liga (İspanya)': 'esp.1', 'La Liga 2 (İspanya 2)': 'esp.2',
  'Serie A (İtalya)': 'ita.1', 'Serie B (İtalya 2)': 'ita.2', 'Bundesliga (Almanya)': 'ger.1', '2. Bundesliga (Almanya 2)': 'ger.2', 'Ligue 1 (Fransa)': 'fra.1', 'Ligue 2 (Fransa 2)': 'fra.2',
  'Eredivisie (Hollanda)': 'ned.1', 'Liga Portugal (Portekiz)': 'por.1', 'Pro League (Belçika)': 'bel.1', 'Premiership (İskoçya)': 'sco.1', 'Championship (İskoçya 2)': 'sco.2', 'Super League (Yunanistan)': 'gre.1', 'Série A (Brezilya)': 'bra.1', 'MLS (ABD)': 'usa.1', 'Bundesliga (Avusturya)': 'aut.1', 'Superliga (Danimarka)': 'den.1', 'Saudi Pro League (Suudi Arabistan)': 'ksa.1',
  'Şampiyonlar Ligi': 'uefa.champions', 'Avrupa Ligi': 'uefa.europa', 'Konferans Ligi': 'uefa.europa.conf' };
FS.ekLU = {};
FS.ekDec = (s) => String(s || '').split('|').filter(Boolean).map((x) => x.split('~'));
FS.ekRows = (r) => {
  const d = dash.data('eksik');
  if (!d || d.status !== 'ok') return null;
  const m = {};
  d.data.forEach((x) => { if (x.league === r.league && x.home === r.home && x.away === r.away) m[x.side] = x; });
  return m.h || m.a ? m : null;
};
// Sayfa açıkken ilk 11'i ESPN'den alır (maç başladıysa ya da 90 dakika içinde başlayacaksa); yalnızca dışarıya bağlanabilen sayfalarda çalışır
FS.ekFetch = (r, eid) => {
  const now = Date.now(), c = FS.ekLU[eid], slug = FS.SLUG[r.league];
  if (!eid || !slug || (c && (c.busy || c.h || now - c.at < 5 * 60e3))) return;
  if (!(r.state === 'in' || r.state === 'post' || (r.ts && r.ts - now < 90 * 60e3))) return;
  FS.ekLU[eid] = { ...(c || {}), busy: true, at: now };
  fetch(`https://site.web.api.espn.com/apis/site/v2/sports/soccer/${slug}/summary?event=${eid}`).then((x) => (x.ok ? x.json() : Promise.reject(x.status))).then((j) => {
    const o = { at: Date.now() };
    (j.rosters || []).forEach((t) => {
      const ro = t.roster || [], xi = ro.filter((p) => p.starter && p.athlete).map((p) => String(p.athlete.id));
      if (xi.length >= 11) o[t.homeAway === 'home' ? 'h' : 'a'] = { form: t.formation || '', xi: new Set(xi), sq: new Set(ro.filter((p) => p.athlete).map((p) => String(p.athlete.id))) };
    });
    FS.ekLU[eid] = o;
    if (o.h || o.a) dash.setParams({ ekv: String(o.at) });
  }).catch(() => { FS.ekLU[eid] = { at: Date.now() }; });
};
FS.ekSide = (x, live) => {
  if (!x) return null;
  const mx = Math.max(1, +x.mx || 1), tot = Math.max(1, +x.tot || 1);
  const L = FS.ekDec(x.inj).map(([id, name, pos, reason, detail, starts, g, a, w]) => ({ id, name, pos, reason, detail, starts: +starts || 0, g: +g || 0, a: +a || 0, w: +w || 0 }));
  let lu = live;
  if (!lu && x.lu) { const [form, xi, sq] = String(x.lu).split(';'); lu = { form, xi: new Set((xi || '').split(',')), sq: new Set((sq || '').split(',')) }; }
  if (lu) {
    const have = new Set(L.map((p) => p.id));
    FS.ekDec(x.reg).forEach(([id, name, pos, starts, g, a]) => {
      if (have.has(id) || +starts < Math.max(3, 0.55 * mx)) return;
      if (!lu.sq.has(id)) L.push({ id, name, pos, reason: 'kadroda yok', detail: 'maç kadrosunda değil', starts: +starts, g: +g, a: +a, w: 1 });
      else if (!lu.xi.has(id)) L.push({ id, name, pos, reason: 'yedek', detail: "ilk 11'de değil", starts: +starts, g: +g, a: +a, w: 0.6 });
    });
  }
  const loss = Math.min(0.6, L.reduce((s, p) => s + p.w * (p.g + 0.7 * p.a), 0) / tot);
  const reg = L.reduce((s, p) => s + p.w * Math.min(1, p.starts / mx), 0);
  let dfx = 0;
  L.forEach((p) => { const rr = Math.min(1, p.starts / mx); if (p.pos === 'G' && rr >= 0.6) dfx += 0.1 * p.w; else if (p.pos === 'D' && rr >= 0.45) dfx += 0.045 * p.w * rr; else if (p.pos === 'M' && rr >= 0.5) dfx += 0.02 * p.w * rr; });
  L.sort((p, q) => q.w * (q.starts / mx + (q.g + 0.7 * q.a) / 3) - p.w * (p.starts / mx + (p.g + 0.7 * p.a) / 3));
  return { list: L, att: 1 - 0.55 * loss - Math.min(0.1, Math.max(0, reg - 2) * 0.03), defx: 1 + Math.min(0.22, dfx), loss, mx, lineup: !!lu, form: lu ? lu.form : '', fpl: /fpl/.test(x.src || ''), risk: FS.ekDec(x.risk), eid: String(x.eid || '') };
};
// Poisson ile 1 / X / 2
FS.wdl = (a, b) => {
  const P = (l) => { const o = [Math.exp(-l)]; for (let i = 1; i <= 10; i++) o.push((o[i - 1] * l) / i); return o; };
  const A = P(a), B = P(b); let w = 0, d = 0, l = 0;
  A.forEach((x, i) => B.forEach((y, j) => { if (i > j) w += x * y; else if (i === j) d += x * y; else l += x * y; }));
  return [w, d, l];
};
FS.eksik = (r) => {
  const m = FS.ekRows(r);
  if (!m) return null;
  const eid = String((m.h || m.a).eid || '');
  FS.ekFetch(r, eid);
  const live = FS.ekLU[eid] || {};
  const h = FS.ekSide(m.h, live.h), a = FS.ekSide(m.a, live.a);
  const out = { h, a };
  if (h && a && r.xgH > 0 && r.xgA > 0) {
    const xgH = Math.round(r.xgH * h.att * a.defx * 100) / 100, xgA = Math.round(r.xgA * a.att * h.defx * 100) / 100;
    const b0 = FS.wdl(+r.xgH, +r.xgA), b1 = FS.wdl(xgH, xgA);
    let p = r.pH != null ? [r.pH / 100 + b1[0] - b0[0], r.pD / 100 + b1[1] - b0[1], r.pA / 100 + b1[2] - b0[2]] : b1;
    p = p.map((v) => Math.max(0.01, v)); const s = p[0] + p[1] + p[2];
    const pH = Math.round((100 * p[0]) / s), pA = Math.round((100 * p[2]) / s);
    const pO = r.pO25 != null ? Math.round(r.pO25 + 100 * ((FS.poisGE(xgH + xgA, 3) || 0) - (FS.poisGE(+r.xgH + +r.xgA, 3) || 0))) : null;
    out.adj = { xgH, xgA, xgT: FS.r1(xgH + xgA), pH, pA, pD: 100 - pH - pA, pO25: pO, changed: Math.abs(xgH - r.xgH) >= 0.05 || Math.abs(xgA - r.xgA) >= 0.05 };
  }
  return out;
};

// Hakemlerin bu sezon yönettiği maçlarda maç başı kart (sarı + kırmızı); football-data yalnızca İngiltere ve İskoçya liglerinde hakem verir
FS.refMap = (matches) => {
  if (FS._refSrc === matches) return FS._ref;
  const m = {};
  matches.forEach((x) => {
    if (!x.ref) return;
    const o = m[x.ref] || (m[x.ref] = { n: 0, k: 0 });
    o.n++; o.k += (+x.hy || 0) + (+x.ay || 0) + (+x.hr || 0) + (+x.ar || 0);
  });
  FS._refSrc = matches; FS._ref = m;
  return m;
};

// Tahmin karnesi: biten maçlarda bahis favorisi, oranlara göre 2.5 gol tahmini ve KG tahmini (iki takımın o maça kadarki KG oranı) ne sıklıkla tuttu
FS.haftaBas = (d) => { const t = Date.parse(d + 'T12:00:00Z'), wd = new Date(t).getUTCDay(); return new Date(t - ((wd + 5) % 7) * 864e5).toISOString().slice(0, 10); };
FS.BANDS = [['<50', 'Favori olasılığı %50 altı'], ['50-60', 'Favori %50–60'], ['60-70', 'Favori %60–70'], ['70+', 'Favori %70 ve üstü']];
dash.calc('karne', {
  inputs: ['matches'],
  title: 'Tahmin karnesi',
  description: 'Bu sezon biten maçlarda üç tahminin tutma yüzdesi: bahis favorisi kazandı mı, oranlara göre 2.5 gol üst/alt tahmini tuttu mu, iki takımın o maça kadarki karşılıklı gol oranına göre KG var/yok tahmini tuttu mu. grp: lig (her lig), hafta (seçili ligin son 8 haftası), band (favorinin olasılık aralığı, tüm ligler).',
  fn: (matches) => {
    const lg = FS.league(), by = { lig: {}, hafta: {}, band: {}, thafta: {} }, tot = { n: 0, fav: 0, favN: 0, ou: 0, ouN: 0, kg: 0, kgN: 0 };
    const add = (o, e) => { o.n++; [['fav', 'favN'], ['ou', 'ouN'], ['kg', 'kgN']].forEach(([k, kn]) => { if (e[k] != null) { o[kn]++; if (e[k]) o[k]++; } }); };
    const box = (grp, k) => by[grp][k] || (by[grp][k] = { n: 0, fav: 0, favN: 0, ou: 0, ouN: 0, kg: 0, kgN: 0 });
    FS.LEAGUES.forEach(([name]) => {
      if (FS.CUPS.has(name)) return;
      const seen = {};
      FS.rows(matches, name).forEach((m) => {
        const oh = +m.oh, od = +m.od, oa = +m.oa, ov = +m.o25, un = +m.u25, e = {};
        const sH = seen[m.home] || (seen[m.home] = [0, 0]), sA = seen[m.away] || (seen[m.away] = [0, 0]);
        if (oh > 0 && od > 0 && oa > 0) {
          const s = 1 / oh + 1 / od + 1 / oa, p = [1 / oh / s, 1 / od / s, 1 / oa / s], mx = Math.max(...p);
          e.fav = p.indexOf(mx) === (m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2); e.p = mx;
        }
        if (ov > 0 && un > 0) e.ou = (1 / ov / (1 / ov + 1 / un) >= 0.5) === (m.hg + m.ag > 2);
        if (sH[0] >= 3 && sA[0] >= 3) e.kg = ((sH[1] / sH[0] + sA[1] / sA[0]) / 2 >= 0.55) === (m.hg > 0 && m.ag > 0);
        const bt = m.hg > 0 && m.ag > 0;
        sH[0]++; sA[0]++; if (bt) { sH[1]++; sA[1]++; }
        if (e.fav == null && e.ou == null && e.kg == null) return;
        add(box('lig', name), e); add(tot, e);
        if (name === lg) add(box('hafta', FS.haftaBas(m.date)), e);
        add(box('thafta', FS.haftaBas(m.date)), e);
        if (e.p != null) add(box('band', e.p < 0.5 ? '<50' : e.p < 0.6 ? '50-60' : e.p < 0.7 ? '60-70' : '70+'), { fav: e.fav });
      });
    });
    const pc = (a, n) => (n ? Math.round((100 * a) / n) : null);
    const row = (grp, key, label, o, extra) => ({ grp, key, label, n: o.n, fav: pc(o.fav, o.favN), favN: o.favN, ou: pc(o.ou, o.ouN), ouN: o.ouN, kg: pc(o.kg, o.kgN), kgN: o.kgN, ...(extra || {}) });
    const out = [row('tum', 'tum', 'Tüm ligler', tot)];
    FS.LEAGUES.forEach(([name, flag, short, lvl]) => { if (by.lig[name]) out.push(row('lig', name, `${flag} ${short}${lvl === 2 ? ' (2)' : ''}`, by.lig[name], { sel: name === lg })); });
    const fmt = (d) => new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));
    Object.keys(by.hafta).sort().slice(-8).reverse().forEach((k) => out.push(row('hafta', k, `${fmt(k)} – ${fmt(new Date(Date.parse(k + 'T00:00:00Z') + 6 * 864e5).toISOString().slice(0, 10))}`, by.hafta[k])));
    FS.BANDS.forEach(([k, label]) => { if (by.band[k]) out.push(row('band', k, label, by.band[k])); });
    Object.keys(by.thafta).sort().slice(-6).reverse().forEach((k) => out.push(row('thafta', k, `${fmt(k)} – ${fmt(new Date(Date.parse(k + 'T00:00:00Z') + 6 * 864e5).toISOString().slice(0, 10))}`, by.thafta[k], { favW: by.thafta[k].fav, ouW: by.thafta[k].ou })));
    return out;
  },
});

// "Bizim favorimiz" geriye dönük karnesi: bu sezon biten her maçta, yalnızca o maça kadarki verilerle
// (takımların o güne kadarki gol / korner / kart ortalamaları + maç öncesi bahis oranları) seçilecek favoriyi bulur ve tuttu mu bakar.
dash.calc('favkarne', {
  inputs: ['matches'],
  title: 'Bizim favorimiz: tutma karnesi',
  description: 'Her biten lig maçı için maç öncesi verilerle seçilen "bizim favorimiz" tahmini (en olası sonuç, gol, korner ya da kart tahmini) ve tutup tutmadığı. Takımın en az 3 maçı olmalı.',
  fn: (matches) => {
    if (typeof FS.favoriSec !== 'function') return [];
    const out = [], fin = (v) => v !== '' && v != null && isFinite(+v);
    FS.LEAGUES.forEach(([name, flag, short]) => {
      if (FS.CUPS.has(name)) return;
      const T = {}, tt = (n) => T[n] || (T[n] = { n: 0, gf: 0, ga: 0, o25: 0, bt: 0, cn: 0, cf: 0, ca: 0, c10: 0, kn: 0, kf: 0, ka: 0, k5: 0 });
      FS.rows(matches, name).forEach((m) => {
        const H = tt(m.home), A = tt(m.away), hasC = fin(m.hc) && fin(m.ac) && +m.hc + +m.ac > 0, hasK = hasC || +m.hy + +m.ay + +m.hr + +m.ar > 0;
        const cT = hasC ? +m.hc + +m.ac : null, kH = hasK ? +m.hy + (+m.hr || 0) : 0, kA = hasK ? +m.ay + (+m.ar || 0) : 0, kT = hasK ? kH + kA : null;
        if (H.n >= 3 && A.n >= 3) {
          const oh = +m.oh, od = +m.od, oa = +m.oa, ov = +m.o25, un = +m.u25, has = oh > 0 && od > 0 && oa > 0, s3 = has ? 1 / oh + 1 / od + 1 / oa : 1;
          const pH = has ? Math.round(100 / oh / s3) : null, pA = has ? Math.round(100 / oa / s3) : null;
          const r = { home: m.home, away: m.away, pH, pA, pD: has ? 100 - pH - pA : null, pO25: ov > 0 && un > 0 ? Math.round(100 / ov / (1 / ov + 1 / un)) : null,
            o25: Math.round((100 * (H.o25 / H.n + A.o25 / A.n)) / 2), btts: Math.round((100 * (H.bt / H.n + A.bt / A.n)) / 2),
            xgT: (H.gf / H.n + A.ga / A.n) / 2 + (A.gf / A.n + H.ga / H.n) / 2,
            xcT: H.cn >= 3 && A.cn >= 3 ? (H.cf / H.cn + A.ca / A.cn) / 2 + (A.cf / A.cn + H.ca / H.cn) / 2 : null, c95: H.cn >= 3 && A.cn >= 3 ? Math.round((100 * (H.c10 / H.cn + A.c10 / A.cn)) / 2) : null,
            xkT: H.kn >= 3 && A.kn >= 3 ? (H.kf / H.kn + A.ka / A.kn) / 2 + (A.kf / A.kn + H.ka / H.kn) / 2 : null, k45: H.kn >= 3 && A.kn >= 3 ? Math.round((100 * (H.k5 / H.kn + A.k5 / A.kn)) / 2) : null };
          const L = FS.favoriSec(r), res = { hg: m.hg, ag: m.ag, c: cT, k: kT };
          const ev = L.map((x) => ({ cat: x.cat, t: x.t, p: x.p, ok: x.chk ? x.chk(res) : null })).filter((x) => x.ok != null);
          if (ev.length) {
            const top = ev[0];
            out.push({ league: name, flag, short, date: m.date, home: m.home, away: m.away, score: `${m.hg}-${m.ag}`, c: cT, k: kT, cat: top.cat, pick: top.t, p: top.p, ok: top.ok,
              cats: ev.map((x) => `${x.cat}~${x.ok ? 1 : 0}~${x.p}`).join('|') });
          }
        }
        // maçtan sonra takım istatistiklerini güncelle
        [[H, m.hg, m.ag, m.hc, m.ac, kH, kA], [A, m.ag, m.hg, m.ac, m.hc, kA, kH]].forEach(([o, f, g, cf, ca, kf, ka]) => {
          o.n++; o.gf += f; o.ga += g; if (f + g > 2) o.o25++; if (f > 0 && g > 0) o.bt++;
          if (hasC) { o.cn++; o.cf += +cf; o.ca += +ca; if (cT >= 10) o.c10++; }
          if (hasK) { o.kn++; o.kf += kf; o.ka += ka; if (kT >= 5) o.k5++; }
        });
      });
    });
    return out.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
  },
});

// Kupon: seçimler bu tarayıcıda saklanır; toplam oran oranların çarpımı, tutma olasılığı olasılıkların çarpımı (maçlar bağımsız sayılır)
FS.KUPON = 'cef-kupon';
FS.kupon = () => { let L = null; try { L = JSON.parse(localStorage.getItem(FS.KUPON)); } catch {} return (L || FS._kup || []).filter((x) => !(x.ts && x.ts < Date.now() - 3 * 3600e3)); };
FS.kuponSet = (L) => { FS._kup = L; try { localStorage.setItem(FS.KUPON, JSON.stringify(L)); } catch {} dash.draw('kupon'); dash.draw('mac-detay'); };
FS.kuponToggle = (it) => {
  const L = FS.kupon(), old = L.find((x) => x.mac === it.mac);
  const rest = L.filter((x) => x.mac !== it.mac);
  if (!old || old.id !== it.id) rest.push(it);
  FS.kuponSet(rest);
};
FS.kuponTop = (L) => ({ odd: L.reduce((a, x) => a * (+x.odd || 1), 1), p: L.reduce((a, x) => a * ((+x.p || 0) / 100), 1) });

// ESPN maç numarası (skorlar verisinden) ve aralarındaki son maçlar
FS.eidOf = (r) => {
  const d = dash.data('skorlar');
  if (!d || d.status !== 'ok') return '';
  const s = d.data.find((x) => x.league === r.league && x.home === r.home && x.away === r.away);
  return s ? String(s.eid || '') : '';
};
FS.h2hOf = (r) => {
  const d = dash.data('h2h'), eid = FS.eidOf(r);
  if (!eid || !d || d.status !== 'ok') return [];
  return d.data.filter((x) => String(x.eid) === eid).sort((a, b) => (a.date < b.date ? 1 : -1));
};
