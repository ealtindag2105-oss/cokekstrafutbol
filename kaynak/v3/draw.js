// Yardımcılar
Object.assign(window.FS, {
  state(el, ...ids) {
    const st = ids.map((id) => dash.data(id).status);
    el.classList.toggle('dash-skeleton', st.some((s) => s === 'loading'));
    if (st.some((s) => s === 'error')) return 'error';
    return st.every((s) => s === 'ok') ? 'ok' : 'wait';
  },
  msg(el, cls, text) { const p = document.createElement('p'); p.className = cls; p.textContent = text; el.append(p); },
  dec: (v) => d3.format('.1f')(v).replace('.', ','),
  date: (v, f) => d3.utcFormat(f || '%d.%m.%Y')(new Date(v + 'T00:00:00Z')),
  tip(el, ev, text) {
    let tip = el.querySelector('.fs-tip');
    if (!tip) { tip = document.createElement('div'); tip.className = 'fs-tip'; el.append(tip); }
    tip.hidden = false; tip.textContent = text;
    const [px, py] = d3.pointer(ev, el);
    tip.style.left = Math.max(0, Math.min(px + 12, el.clientWidth - tip.offsetWidth)) + 'px';
    tip.style.top = Math.max(0, py - tip.offsetHeight - 8) + 'px';
  },
  untip(el) { const t = el.querySelector('.fs-tip'); if (t) t.hidden = true; },
  first(id, field) { const r = dash.data(id); return r.status === 'ok' && Array.isArray(r.data) && r.data[0] ? r.data[0][field] : null; },
  favRow() { const f = dash.data('favori'); return f.status === 'ok' && Array.isArray(f.data) && f.data[0] ? f.data[0] : null; },
  isNight() { if (FS.theme != null) return FS.theme; const f = FS.favRow(); return !!(f && f.theme === 'night'); },
  async save(row) {
    let ok = true;
    try {
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
      await db.doc(`data/users/${await user.id()}/fav`).set(row);
    } catch { ok = false; }
    document.querySelectorAll('#unsaved').forEach((p) => { p.hidden = ok; });
  },
  chips(s, small) {
    const w = document.createElement('span'); w.className = small ? 'fs-form sm' : 'fs-form';
    String(s || '').split('').forEach((c) => { const x = document.createElement('span'); x.className = c; x.textContent = c; w.append(x); });
    return w;
  },
  el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; },
  badgeEl(name, cls) { const b = FS.el('span', 'fs-badge ' + (cls || 'sm')); FS.badge(b, name); return b; },
});

// Sayfa durumu: favori, tema, görünüm düğmeleri, takım rengi
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => dash.setParams({ tablo: b.dataset.mode })));
document.querySelectorAll('#lig-metrik').forEach((s) => s.addEventListener('change', () => dash.setParams({ ligmetrik: s.value })));

dash.onData(() => {
  const f = dash.data('favori');
  if (!FS._favDone && f.status !== 'loading') {
    FS._favDone = true;
    const fav = FS.favRow();
    if (fav && fav.team && !dash.params().team) dash.setParams({ league: fav.league, team: fav.team, mac: null });
  }
  document.querySelectorAll('.fs').forEach((r) => r.classList.toggle('night', FS.isNight()));
  document.body.classList.toggle('night', FS.isNight());
  const mode = dash.params().tablo || 'genel';
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  document.querySelectorAll('#lig-metrik').forEach((s) => { if (document.activeElement !== s) s.value = dash.params().ligmetrik || 'gpm'; });
  const t = FS.first('team', 'team');
  document.querySelectorAll('.fs-teamhead').forEach((h) => {
    h.style.background = t ? `linear-gradient(120deg, hsl(${FS.hue(t)} 62% 45% / .28), hsl(${FS.hue(t)} 62% 45% / .04) 70%)` : '';
  });
});

FS.temaBtn = (b) => {
  const night = FS.isNight();
  b.textContent = night ? '☀️ Gündüz modu' : '🌙 Gece modu';
  b.title = night ? 'Açık renklere geç' : 'Koyu renklere geç';
  b.onclick = () => {
    FS.theme = !night;
    document.querySelectorAll('.fs').forEach((r) => r.classList.toggle('night', FS.theme));
    document.body.classList.toggle('night', FS.theme);
    dash.draw('tema-btn'); dash.draw('tema-nav');
    const fav = FS.favRow() || {};
    FS.save({ league: fav.league || '', team: fav.team || '', theme: FS.theme ? 'night' : 'day' });
  };
};
// Favori takım gol bildirimi (tarayıcı bildirimi; yalnızca canlı skor çalışan tam sitede)
// Sayfa kapalıyken bildirim için Cloudflare Worker adresi (push/KURULUM.md). Boşsa yalnızca sayfa açıkken bildirim gelir.
FS.PUSH = '';
FS.pushVar = () => !!FS.PUSH && 'serviceWorker' in navigator && 'PushManager' in window && /github\.io$/.test(location.hostname);
FS.pushAbone = async () => {
  if (!FS.pushVar()) return false;
  try {
    const reg = await navigator.serviceWorker.ready, { key } = await fetch(FS.PUSH + '/vapid').then((r) => r.json());
    const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/')), u8 = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8 }));
    const fav = FS.favRow() || {}, tid = fav.team ? FS.logoId(fav.team) : '';
    const teams = tid && FS.SLUG[fav.league] ? [{ id: tid, lg: FS.SLUG[fav.league], name: fav.team }] : [];
    const r = await fetch(FS.PUSH + '/abone', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub: sub.toJSON(), teams }) }).then((x) => x.json());
    if (!r.ok) return false;
    localStorage.setItem('fs-push-id', r.id); localStorage.setItem('fs-push-team', fav.team || '');
    const c = await caches.open('fs-push'); await c.put('/fs-push-ayar', new Response(JSON.stringify({ url: FS.PUSH, id: r.id })));
    return true;
  } catch (e) { return false; }
};
FS.pushIptal = async () => {
  try {
    const id = localStorage.getItem('fs-push-id'); localStorage.removeItem('fs-push-id');
    if (FS.PUSH && id) fetch(FS.PUSH + '/iptal', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) }).catch(() => {});
    const reg = await navigator.serviceWorker.getRegistration(), sub = reg && (await reg.pushManager.getSubscription());
    if (sub) await sub.unsubscribe();
  } catch (e) { /* yok */ }
};
FS.bildirimOn = () => { try { return localStorage.getItem('fs-bildirim') === '1' && 'Notification' in window && Notification.permission === 'granted'; } catch { return false; } };
FS.zilBtn = (b) => {
  const ok = 'Notification' in window, on = FS.bildirimOn(), fav = (FS.favRow() || {}).team;
  b.hidden = !ok || !/github\.io$/.test(location.hostname) && location.hostname !== 'localhost';
  b.textContent = on ? '🔔 Gol bildirimi açık' : '🔕 Gol bildirimi';
  b.title = on ? `${fav || 'Favori takımın'} gol atınca/yiyince bildirim gelir${FS.pushVar() ? ' (site kapalıyken de)' : ''}. Kapatmak için tıkla.` : 'Favori takımın maçında gol olunca bildirim al';
  if (on && FS.pushVar() && (localStorage.getItem('fs-push-team') || '') !== (fav || '')) FS.pushAbone();
  b.onclick = async () => {
    if (FS.bildirimOn()) { localStorage.setItem('fs-bildirim', '0'); FS.pushIptal(); }
    else {
      const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (p !== 'granted') { alert('Bildirim izni verilmedi. Tarayıcı ayarlarından bu siteye bildirim izni verebilirsin.'); return; }
      localStorage.setItem('fs-bildirim', '1');
      const kapali = await FS.pushAbone();
      if (!fav) alert('Bildirimler açıldı. Hangi takım için bildirim geleceğini seçmek için bir takım sayfasında "⭐ Favorim yap" düğmesine bas.');
      else new Notification('🔔 Gol bildirimi açık', { body: `${fav} maçlarında gol olunca haber vereceğiz${kapali ? ', site kapalıyken bile' : ' (site bir sekmede açıkken)'}.`, tag: 'fs-test' });
    }
    document.querySelectorAll('[data-draw^="zil"]').forEach((x) => FS.zilBtn(x));
  };
};
window.FSGOL = (evs) => {
  if (!FS.bildirimOn() || (FS.pushVar() && localStorage.getItem('fs-push-id'))) return; // kapalı-sayfa bildirimi zaten gelecek
  const fav = (FS.favRow() || {}).team; if (!fav) return;
  evs.filter((e) => e.home === fav || e.away === fav).forEach((e) => {
    const t = e.kind === 'son' ? `🏁 Maç bitti: ${e.home} ${e.hg}-${e.ag} ${e.away}` : e.scorer === fav ? `⚽ GOL! ${fav} attı!` : `😬 Gol yedik: ${e.scorer} attı`;
    const n = new Notification(t, { body: `${e.home} ${e.hg}-${e.ag} ${e.away}${e.clock ? ' (' + e.clock + ')' : ''}`, tag: 'fs-' + e.home + e.away + e.hg + e.ag });
    n.onclick = () => { window.focus(); n.close(); };
  });
};
dash.draw('zil-nav', FS.zilBtn);
dash.draw('tema-btn', FS.temaBtn);
dash.draw('tema-nav', FS.temaBtn);

dash.draw('fav-btn', (b) => {
  const t = FS.first('team', 'team'), fav = FS.favRow();
  const on = !!(t && fav && fav.team === t);
  b.textContent = on ? '★ Favori takımın' : '☆ Favori yap';
  b.setAttribute('aria-pressed', String(on));
  b.onclick = () => {
    if (!t) return;
    const theme = FS.isNight() ? 'night' : 'day';
    FS.save(on ? { league: '', team: '', theme } : { league: FS.league(), team: t, theme });
  };
});

// Seçimler
dash.draw('lig-sec', (box) => {
  const d = dash.data('matches');
  const have = new Set((d.status === 'ok' ? d.data : []).map((r) => r.league));
  const cur = FS.league();
  box.replaceChildren(...FS.LEAGUES.filter(([n]) => have.has(n)).map(([n, flag, short, tier]) => {
    const b = FS.el('button', 'fs-chip');
    b.type = 'button'; b.title = n; b.setAttribute('aria-pressed', String(n === cur));
    b.append(FS.el('span', '', flag), FS.el('span', '', short));
    if (tier === 2) b.append(FS.el('span', 't2', '2. lig'));
    b.onclick = () => dash.setParams({ league: n, team: null, mac: null, rakip: null });
    return b;
  }));
});

dash.draw('takim-sec', (sel) => {
  const d = dash.data('standings');
  const rows = d.status === 'ok' ? d.data.slice().sort((a, b) => a.team.localeCompare(b.team, 'tr')) : [];
  sel.replaceChildren(...rows.map((r) => new Option(r.team, r.team)));
  if (rows.length) sel.value = FS.pick(d.data);
  sel.onchange = () => dash.setParams({ team: sel.value, mac: null });
});

dash.draw('rakip-sec', (sel) => {
  const d = dash.data('standings');
  const st = d.status === 'ok' ? d.data : [];
  const a = st.length ? FS.pick(st) : null;
  const rows = st.filter((r) => r.team !== a).sort((x, y) => x.team.localeCompare(y.team, 'tr'));
  sel.replaceChildren(...rows.map((r) => new Option(r.team, r.team)));
  if (rows.length) sel.value = FS.rakip(st);
  sel.onchange = () => dash.setParams({ rakip: sel.value });
});

dash.draw('lig-adi', (el) => { el.textContent = FS.league(); });

const single = (name, id, field, fmt) => dash.draw(name, (el) => {
  const st = FS.state(el, id);
  const v = FS.first(id, field);
  el.textContent = st === 'ok' && v != null && v !== '' ? (fmt ? fmt(v) : String(v)) : '—';
});
single('lider', 'ozet', 'leader'); single('lider-puan', 'ozet', 'leaderPts'); single('ikinci', 'ozet', 'second'); single('fark', 'ozet', 'gap');
single('p-lider', 'ozet', 'leaderPts'); single('mbg', 'ligort', 'gpm', FS.dec); single('p-mac', 'ligort', 'matches');
single('son-mac', 'guncel', 'last', (v) => FS.date(v));
single('takim-adi', 'team', 'team'); single('t-pts', 'team', 'pts'); single('t-rank', 'team', 'rank'); single('t-teams', 'team', 'teams');
single('t-p', 'team', 'p'); single('t-w', 'team', 'w'); single('t-d', 'team', 'd'); single('t-l', 'team', 'l');
single('t-gf', 'team', 'gf'); single('t-ga', 'team', 'ga'); single('t-gd', 'team', 'gd');
single('t-sh', 'team', 'shpg', FS.dec); single('t-sot', 'team', 'sotpg', FS.dec); single('t-winpct', 'team', 'winpct');
single('t-opp', 'team', 'oppRank', FS.dec); single('t-next', 'team', 'next'); single('t-nextrank', 'team', 'nextRank'); single('t-nextvenue', 'team', 'nextVenue');
single('ik-a', 'ikili', 'aTeam'); single('ik-b', 'ikili', 'bTeam'); single('ik-ar', 'ikili', 'aRank'); single('ik-br', 'ikili', 'bRank');
single('fx-ev', 'macBilgi', 'home'); single('fx-dep', 'macBilgi', 'away');
single('fx-evrek', 'macBilgi', 'homeRec'); single('fx-deprek', 'macBilgi', 'awayRec'); single('fx-h2h', 'macBilgi', 'h2h');
single('xg-h', 'macBilgi', 'xgHome', FS.dec); single('xg-a', 'macBilgi', 'xgAway', FS.dec); single('xg-t', 'macBilgi', 'xgTotal', FS.dec);

dash.draw('t-badge', (el) => FS.badge(el, FS.first('team', 'team')));
dash.draw('ik-b1', (el) => FS.badge(el, FS.first('ikili', 'aTeam')));
dash.draw('ik-b2', (el) => FS.badge(el, FS.first('ikili', 'bTeam')));
dash.draw('fx-b1', (el) => FS.badge(el, FS.first('macBilgi', 'home')));
dash.draw('fx-b2', (el) => FS.badge(el, FS.first('macBilgi', 'away')));
dash.draw('leg-t', (el) => { const t = FS.first('team', 'team'); el.style.background = t ? FS.color(t) : dash.colors[0]; });

dash.draw('t-form', (el) => {
  const st = FS.state(el, 'team');
  const f = FS.first('team', 'form');
  if (st !== 'ok' || f == null) { el.textContent = '—'; return; }
  el.replaceChildren(...FS.chips(f).childNodes);
});

// Maç maç goller
dash.draw('mac-grafik', (el) => {
  const st = FS.state(el, 'teamGames');
  el.replaceChildren();
  if (st !== 'ok') { if (st === 'error') FS.msg(el, 'fs-err', 'Maç verisi yüklenemedi.'); return; }
  const rows = dash.data('teamGames').data;
  if (!rows.length) { FS.msg(el, 'fs-note', 'Bu takımın henüz maçı yok.'); return; }
  const W = el.clientWidth || 320, H = 250, m = { t: 20, r: 8, b: 26, l: 28 };
  const max = Math.max(1, d3.max(rows, (r) => Math.max(r.gf, r.ga)));
  const x = d3.scaleBand().domain(rows.map((r) => r.no)).range([m.l, W - m.r]).padding(0.28);
  const y = d3.scaleLinear().domain([-max, max]).range([H - m.b, m.t]).nice();
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img')
    .attr('aria-label', 'Seçili takımın her maçta attığı (yukarı) ve yediği (aşağı) gol sayısı');
  svg.append('g').selectAll('line').data(y.ticks(4)).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y).style('stroke', 'var(--cds-chart-grid)');
  svg.append('g').selectAll('text').data(y.ticks(4).filter(Number.isInteger)).join('text').attr('x', m.l - 6).attr('y', (d) => y(d) + 4).attr('text-anchor', 'end').text((d) => Math.abs(d));
  svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(0)).attr('y2', y(0)).style('stroke', 'var(--cds-chart-axis)');
  const g = svg.append('g').selectAll('g').data(rows).join('g');
  const rr = Math.min(4, x.bandwidth() / 3);
  g.append('rect').attr('x', (r) => x(r.no)).attr('width', x.bandwidth()).attr('y', (r) => y(r.gf)).attr('height', (r) => y(0) - y(r.gf)).attr('rx', rr).style('fill', 'var(--win)');
  g.append('rect').attr('x', (r) => x(r.no)).attr('width', x.bandwidth()).attr('y', y(0)).attr('height', (r) => y(-r.ga) - y(0)).attr('rx', rr).style('fill', 'var(--loss)');
  g.append('circle').attr('cx', (r) => x(r.no) + x.bandwidth() / 2).attr('cy', H - m.b + 12).attr('r', 4)
    .style('fill', (r) => (r.res === 'G' ? 'var(--win)' : r.res === 'M' ? 'var(--loss)' : 'var(--draw)'));
  g.append('rect').attr('x', (r) => x(r.no) - (x.step() * x.paddingInner()) / 2).attr('width', x.step()).attr('y', m.t).attr('height', H - m.t).style('fill', 'transparent')
    .on('pointerenter pointermove', (ev, r) => FS.tip(el, ev, `${r.no}. maç · ${FS.date(r.date)}\n${r.venue} · ${r.opp}: ${r.gf}-${r.ga}`))
    .on('pointerleave', () => FS.untip(el));
});

// Yatay karşılaştırma çubukları
const pairBars = (el, rows, aColor, bColor, aName, bName, fmt, label) => {
  const W = el.clientWidth || 320, rowH = 46, m = { t: 2, r: 46, b: 2, l: 100 };
  const H = m.t + m.b + rowH * rows.length;
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', label);
  const g = svg.selectAll('g').data(rows).join('g').attr('transform', (d, i) => `translate(0,${m.t + i * rowH})`);
  g.each(function (r) {
    const x = d3.scaleLinear().domain([0, Math.max(r.a, r.b) || 1]).range([m.l, W - m.r]);
    const s = d3.select(this);
    s.append('text').attr('class', 'lbl').attr('x', m.l - 10).attr('y', rowH / 2 + 4).attr('text-anchor', 'end').text(r.label);
    s.append('rect').attr('x', m.l).attr('y', 6).attr('height', 15).attr('rx', 4).attr('width', Math.max(2, x(r.a) - m.l)).style('fill', aColor);
    s.append('rect').attr('x', m.l).attr('y', 24).attr('height', 15).attr('rx', 4).attr('width', Math.max(2, x(r.b) - m.l)).style('fill', bColor);
    s.append('text').attr('class', 'val').attr('x', x(r.a) + 6).attr('y', 18).text(fmt(r.k, r.a));
    s.append('text').attr('x', x(r.b) + 6).attr('y', 36).text(fmt(r.k, r.b));
  });
  g.append('rect').attr('x', 0).attr('width', W).attr('height', rowH).style('fill', 'transparent')
    .on('pointerenter pointermove', (ev, r) => FS.tip(el, ev, `${r.label}\n${aName}: ${fmt(r.k, r.a)}\n${bName}: ${fmt(r.k, r.b)}`))
    .on('pointerleave', () => FS.untip(el));
};
const fmt2 = (k, v) => (k === 'ppg' ? d3.format('.2f')(v) : d3.format('.1f')(v)).replace('.', ',');

dash.draw('kars-grafik', (el) => {
  const st = FS.state(el, 'team', 'ligort');
  el.replaceChildren();
  if (st !== 'ok') { if (st === 'error') FS.msg(el, 'fs-err', 'Karşılaştırma yüklenemedi.'); return; }
  const t = dash.data('team').data[0], l = dash.data('ligort').data[0];
  if (!t || !l) return;
  const rows = [['gfpg', 'Atılan gol'], ['gapg', 'Yenilen gol'], ['shpg', 'Şut'], ['sotpg', 'İsabetli şut'], ['corpg', 'Korner'], ['ycpg', 'Sarı kart']]
    .map(([k, label]) => ({ k, label, a: t[k], b: l[k] }));
  pairBars(el, rows, FS.color(t.team), 'var(--cds-chart-muted)', t.team, 'Lig ort.', fmt2, 'Seçili takımın maç başına ortalamalarının lig ortalamasıyla karşılaştırması');
});

dash.draw('ikili-grafik', (el) => {
  const st = FS.state(el, 'ikili');
  el.replaceChildren();
  if (st !== 'ok') { if (st === 'error') FS.msg(el, 'fs-err', 'Karşılaştırma yüklenemedi.'); return; }
  const rows = dash.data('ikili').data;
  if (!rows.length) { FS.msg(el, 'fs-note', 'Karşılaştırılacak takım yok.'); return; }
  const a = rows[0].aTeam, b = rows[0].bTeam;
  pairBars(el, rows.map((r) => ({ k: r.metric, label: r.label, a: r.a, b: r.b })), FS.color(a), FS.color(b), a, b, fmt2, `${a} ve ${b} takımlarının maç başına karşılaştırması`);
});

dash.draw('fx-grafik', (el) => {
  const st = FS.state(el, 'macKars');
  el.replaceChildren();
  if (st !== 'ok') { if (st === 'error') FS.msg(el, 'fs-err', 'Karşılaştırma yüklenemedi.'); return; }
  const rows = dash.data('macKars').data, b = (dash.data('macBilgi').data || [])[0];
  if (!rows.length || !b) { FS.msg(el, 'fs-note', 'Karşılaştırılacak maç yok.'); return; }
  // Maç yayınlarındaki gibi: değerler iki yanda, ölçüt ortada, altında ortadan iki yana açılan çubuk
  const pct = (k) => ['win', 'cs', 'o25', 'btts'].includes(k), fm = (k, v) => (pct(k) ? '%' + v : k === 'ppg' || k === 'rc' ? d3.format('.2f')(v).replace('.', ',') : FS.dec(v));
  const box = FS.el('div', 'fs-tvc');
  box.style.setProperty('--ca', FS.color(b.home));
  box.style.setProperty('--cb', FS.color(b.away));
  const win = (r) => (!r.better || r.home === r.away ? 0 : (r.home > r.away) === (r.better === 'up') ? 1 : 2);
  const sc = [0, 0, 0];
  rows.forEach((r) => sc[win(r)]++);
  const head = FS.el('div', 'th');
  const tm = (n, cls, w) => { const t = FS.el('div', 'tm ' + cls); t.append(FS.badgeEl(n), FS.el('b', '', n), FS.el('span', 'w', `${w} ölçütte önde`)); return t; };
  head.append(tm(b.home, 'a', sc[1]), FS.el('span', 'mid', 'Sezon ortalamaları'), tm(b.away, 'b', sc[2]));
  box.append(head);
  d3.groups(rows, (r) => r.grp).forEach(([g, rs]) => {
    const sec = FS.el('div', 'grp');
    sec.append(FS.el('div', 'gh', g));
    rs.forEach((r) => {
      const w = win(r), row = FS.el('div', 'r'), tot = r.home + r.away || 1;
      row.append(FS.el('b', 'va' + (w === 1 ? ' on' : ''), fm(r.metric, r.home)), FS.el('span', 'k', r.label), FS.el('b', 'vb' + (w === 2 ? ' on' : ''), fm(r.metric, r.away)));
      const bar = FS.el('div', 'bar'), mx = Math.max(r.home, r.away, 1e-9);
      [['a', r.home, w === 2], ['b', r.away, w === 1]].forEach(([c, v, dim]) => {
        const h = FS.el('span', 'h ' + c), i = FS.el('i', dim ? 'dim' : '');
        i.style.width = (100 * v) / mx + '%';
        h.append(i);
        bar.append(h);
      });
      row.append(bar);
      row.title = `${r.label}: ${b.home} ${fm(r.metric, r.home)} · ${b.away} ${fm(r.metric, r.away)}` + (r.better ? (r.better === 'up' ? ' (yüksek olan iyi)' : ' (düşük olan iyi)') : '');
      sec.append(row);
    });
    box.append(sec);
  });
  el.append(box, FS.el('p', 'fs-tvn', 'Kalın ve renkli değer o ölçütte daha iyi olan takım. Yediği gol ve kartlarda düşük olan daha iyidir; 2.5 gol üst ve KG oranları iyi ya da kötü sayılmaz.'));
});

// Puan gidişatı
dash.draw('gidisat-grafik', (el) => {
  const st = FS.state(el, 'gidisat');
  el.replaceChildren();
  if (st !== 'ok') { if (st === 'error') FS.msg(el, 'fs-err', 'Puan gidişatı yüklenemedi.'); return; }
  const rows = dash.data('gidisat').data;
  if (!rows.length) { FS.msg(el, 'fs-note', 'Henüz maç yok.'); return; }
  const sel = FS.first('team', 'team');
  const series = d3.groups(rows, (r) => r.team);
  const W = el.clientWidth || 320, H = 280, m = { t: 14, r: 10, b: 28, l: 34 };
  const maxNo = d3.max(rows, (r) => r.no), maxPts = Math.max(3, d3.max(rows, (r) => r.pts));
  // Sağ uçtaki takım adlarına yer aç
  const probe = d3.select(el).append('svg').attr('width', 10).attr('height', 10);
  const lw = d3.max(series, ([t]) => { const tx = probe.append('text').attr('class', 'lbl').text(t); const w = tx.node().getComputedTextLength(); tx.remove(); return w; }) || 60;
  probe.remove();
  m.r = Math.min(lw + 16, W * 0.35);
  const x = d3.scaleLinear().domain([1, Math.max(2, maxNo)]).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0, maxPts]).nice().range([H - m.b, m.t]);
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img')
    .attr('aria-label', 'Seçili takım, lider ve karşılaştırma takımının maç maç toplam puanı');
  svg.append('g').selectAll('line').data(y.ticks(5)).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y).style('stroke', 'var(--cds-chart-grid)');
  svg.append('g').selectAll('text').data(y.ticks(5)).join('text').attr('x', m.l - 6).attr('y', (d) => y(d) + 4).attr('text-anchor', 'end').text((d) => d);
  const xt = x.ticks(Math.min(maxNo, Math.floor((W - m.l - m.r) / 40))).filter(Number.isInteger);
  svg.append('g').selectAll('text').data(xt).join('text').attr('x', x).attr('y', H - 8).attr('text-anchor', 'middle').text((d) => d);
  svg.append('text').attr('x', W - m.r).attr('y', H - 8).attr('text-anchor', 'end').text('maç');
  const line = d3.line().x((r) => x(r.no)).y((r) => y(r.pts));
  const ends = [];
  series.forEach(([t, s]) => {
    const isSel = t === sel;
    svg.append('path').attr('d', line(s)).style('fill', 'none').style('stroke', FS.color(t)).style('stroke-width', isSel ? 3.5 : 2).style('opacity', isSel ? 1 : 0.75);
    svg.append('g').selectAll('circle').data(s).join('circle').attr('cx', (r) => x(r.no)).attr('cy', (r) => y(r.pts)).attr('r', isSel ? 3.5 : 2.5).style('fill', FS.color(t));
    const last = s[s.length - 1];
    ends.push({ t, x: x(last.no), y: y(last.pts), pts: last.pts, sel: isSel });
  });
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
  ends.forEach((e) => {
    svg.append('text').attr('class', 'lbl').attr('x', e.x + 8).attr('y', e.y + 4).style('font-weight', e.sel ? 700 : 400).style('fill', FS.color(e.t)).text(`${e.t} ${e.pts}`);
  });
  const guide = svg.append('line').attr('y1', m.t).attr('y2', H - m.b).style('stroke', 'var(--cds-chart-reference)').style('opacity', 0);
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).style('fill', 'transparent')
    .on('pointerenter pointermove', (ev) => {
      const no = Math.max(1, Math.min(maxNo, Math.round(x.invert(d3.pointer(ev)[0]))));
      guide.attr('x1', x(no)).attr('x2', x(no)).style('opacity', 1);
      const lines = series.map(([t, s]) => { const r = s.find((q) => q.no === no); return r ? `${t}: ${r.pts} puan (${r.opp})` : null; }).filter(Boolean);
      FS.tip(el, ev, `${no}. maç sonrası\n${lines.join('\n')}`);
    })
    .on('pointerleave', () => { guide.style('opacity', 0); FS.untip(el); });
});

// Fikstür kartları
FS.verdictEl = (r, cls) => {
  const v = FS.verdicts(r);
  if (!v.length) return null;
  const box = FS.el('div', 'fs-vd' + (cls ? ' ' + cls : ''));
  const n = v.filter(([ok]) => ok).length;
  box.append(FS.el('span', 'sum', `Tahmin karnesi ${n}/${v.length}`));
  v.forEach(([ok, t, s]) => { const e = FS.el('span', 'tag ' + (ok ? 'ok' : 'no'), (ok ? '✓ ' : '✗ ') + (cls === 'sm' ? s : t + (ok ? ' · tuttu' : ' · tutmadı'))); e.title = t + (ok ? ' · tuttu' : ' · tutmadı'); box.append(e); });
  return box;
};
FS.o2 = (v) => (v == null || v === '' ? '—' : (+v).toFixed(2).replace('.', ','));
// Oran şeridi: kartlarda öne çıkan pazarlar (gol, KG, korner, kart) ve oranları
FS.oranSerit = (r) => {
  const G = FS.oranlar(r), find = (re) => { for (const g of G) for (const x of g.rows) if (re.test(x.ad)) return x; return null; };
  const b = FS.el('div', 'fs-ors');
  [[/^Toplam gol 2,5/, '⚽ Gol 2,5'], [/^KG/, '🤝 KG'], [/^Toplam korner 9,5/, '🚩 Korner 9,5'], [/^Toplam kart 4,5/, '🟨 Kart 4,5']].forEach(([re, t]) => {
    const x = find(re);
    if (!x || x.oa == null) return;
    const up = x.pa >= 50, c = FS.el('span', 'c' + (x.src === 'gercek' ? ' real' : ''));
    c.title = x.src === 'gercek' ? 'Bahis şirketi oranı' : 'Tahmini oran (sezon istatistiklerinden)';
    c.append(FS.el('i', '', t), FS.el('b', '', `${up ? x.a : x.b} ${FS.o2(up ? x.oa : x.ob)}`), FS.el('small', '', `%${up ? x.pa : x.pb}`));
    b.append(c);
  });
  return b;
};
// Tüm oranlar tablosu
FS.oranTablo = (r) => {
  const G = FS.oranlar(r), w = FS.el('details', 'fs-ort');
  if (!G.length) return w;
  const sm = FS.el('summary', '', '💱 Tüm oranlar: maç sonucu, gol, korner, kart');
  w.append(sm);
  G.forEach((g) => {
    const box = FS.el('div', 'grp');
    box.append(FS.el('div', 'gh', `${g.hd} · ${g.note}`));
    g.rows.forEach((x) => {
      const rw = FS.el('div', 'r' + (x.tri ? ' tri' : ''));
      rw.append(FS.el('span', 'ad', x.ad));
      const cell = (l, o, p, on) => { const c = FS.el('span', 'o' + (on ? ' pk' : '')); c.append(FS.el('i', '', l), FS.el('b', '', FS.o2(o)), FS.el('small', '', p == null ? '' : '%' + p)); return c; };
      if (x.tri) { const mx = Math.max(...x.tri.map((t) => +t[2] || 0)); x.tri.forEach(([l, o, p]) => rw.append(cell(l, o, p, x.src !== 'hesap' && +p === mx))); }
      else rw.append(cell(x.a, x.oa, x.pa, x.pa >= 50), cell(x.b, x.ob, x.pb, x.pb > 50));
      rw.append(FS.el('span', 'src ' + x.src, x.src === 'gercek' ? 'bahis' : x.src === 'hesap' ? 'hesap' : 'tahmini'));
      box.append(rw);
    });
    w.append(box);
  });
  w.append(FS.el('p', 'dis', '"bahis": ESPN\'in verdiği bahis şirketi oranı. "hesap": bahis oranlarından türetildi (çifte şans). "tahmini": iki takımın bu sezonki gol, korner ve kart ortalamalarından hesaplanan adil oran; bahis şirketi korner ve kart oranı vermediği için gerçek bahis oranı değildir. Üst = baremin üstü (ör. toplam gol 2,5 üst = maçta 3 ya da daha fazla gol).'));
  return w;
};
dash.draw('hafta-sec', (box) => {
  const cur = +dash.params().hafta || 0;
  box.replaceChildren();
  [[-1, 'Geçen hafta'], [0, 'Bu hafta'], [1, 'Gelecek hafta']].forEach(([v, t]) => {
    const [a, b] = FS.hafta(v), fm = (x) => x.slice(8, 10) + '.' + x.slice(5, 7);
    const btn = FS.el('button', '');
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(v === cur));
    btn.append(FS.el('span', 'g', t), FS.el('span', 'd', `${fm(a)} – ${fm(b)}`));
    btn.onclick = () => dash.setParams({ hafta: String(v), mac: null });
    box.append(btn);
  });
});
dash.draw('fx-kartlar', (box) => {
  const d = dash.data('fikstur');
  box.replaceChildren();
  FS.state(box, 'fikstur');
  if (d.status !== 'ok') { if (d.status === 'error') FS.msg(box, 'fs-err', 'Fikstür yüklenemedi.'); return; }
  if (!d.data.length) { FS.msg(box, 'fs-note', +dash.params().hafta ? 'Bu ligin gelecek haftaki maçları henüz yayımlanmadı.' : 'Bu ligde bu hafta maç yok.'); return; }
  const sel = FS.pickFx(d.data, dash.data('standings').data || []);
  const n = d.data.filter((r) => r.state === 'post'), hit = n.reduce((a, r) => { const v = FS.verdicts(r)[0]; return a + (v && v[0] ? 1 : 0); }, 0);
  if (n.length) box.append(FS.el('p', 'fs-fxsum', `${['Geçen haftanın', 'Bu haftanın', 'Gelecek haftanın'][(+dash.params().hafta || 0) + 1]} biten ${n.length} maçında maç sonucu tahmini ${hit} kez tuttu (%${Math.round((100 * hit) / n.length)}).`));
  box.append(...d.data.map((r) => {
    const b = FS.el('button', 'fs-fx' + (r.key === sel ? ' sel' : '') + (r.state === 'post' ? ' done' : ''));
    b.type = 'button';
    const when = FS.el('div', 'when');
    when.append(FS.el('span', '', FS.dayLbl(r.day) + (r.time ? ' · ' + r.time : '')));
    if (r.state === 'post' || r.state === 'in') when.append(FS.el('span', 'fs-live' + (r.state === 'in' ? ' on' : ''), r.state === 'in' ? '● ' + r.clock : 'Bitti'));
    else when.append(FS.el('span', 'fs-lean ' + (r.lean === 'Ev sahibi' ? 'ev' : r.lean === 'Deplasman' ? 'dep' : 'den'), r.lean));
    const side = (name, rank, form, g, og) => {
      const row = FS.el('div', 'side');
      row.append(FS.badgeEl(name), FS.el('span', '', name), FS.el('span', 'rk', rank ? rank + '.' : ''));
      if (g != null && g !== '') row.append(FS.el('span', 'sc' + (r.state === 'post' && +g < +og ? ' lose' : ''), String(g)));
      const wrap = FS.el('div'); wrap.style.cssText = 'display:flex;flex-direction:column;gap:4px';
      const f = FS.chips(form, true); f.style.paddingLeft = '40px';
      wrap.append(row, f);
      return wrap;
    };
    b.append(when, side(r.home, r.hRank, r.hForm, r.hg, r.ag), FS.el('div', 'vs', 'VS'), side(r.away, r.aRank, r.aForm, r.ag, r.hg));
    // Oranlar ve tahmin
    const t = FS.tahmin(r), pr = FS.el('div', 'pr');
    const odds = FS.el('div', 'od');
    [['1', r.oh, r.pH], ['X', r.od, r.pD], ['2', r.oa, r.pA]].forEach(([l, o, pp]) => {
      const c = FS.el('span', 'o' + (t.k === l ? ' pk' : ''));
      c.append(FS.el('i', '', l), FS.el('b', '', o ? FS.o2(o) : '—'), FS.el('small', '', pp != null ? '%' + pp : ''));
      odds.append(c);
    });
    if (r.pH != null) pr.append(odds);
    pr.append(FS.el('p', 'tp', `🔮 ${FS.tahminAd(r, t.k)}` + (t.p != null ? ` (%${t.p})` : ' (form eğilimi, oran yok)')));
    const po = r.pO25 ?? r.o25;
    pr.append(FS.el('p', 'mx', `⚽ Gol beklentisi ${FS.dec(r.xgH)}–${FS.dec(r.xgA)} · 🚩 korner ${FS.dec(r.xcT)} · 🟨 kart ${FS.dec(r.xkT)}`));
    b.append(pr);
    { const ec = FS.ekChip(r); if (ec) b.append(ec); }
    const v = FS.verdictEl(r, 'sm');
    if (v) b.append(v);
    b.onclick = () => { dash.setParams({ mac: r.key }); const el = document.getElementById('fikstur-detay'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    return b;
  }));
});
dash.draw('fx-sonuc', (box) => {
  const r = (dash.data('macBilgi').data || [])[0];
  box.replaceChildren();
  box.hidden = !r;
  if (!r) return;
  if (r.state === 'post') {
    box.append(FS.el('p', 'hd', `🏁 Maç bitti: ${r.home} ${r.hg} - ${r.ag} ${r.away}`));
    const v = FS.verdictEl(r);
    if (v) box.append(v);
    const lb = FS.liveBox(r);
    if (lb) box.append(lb);
  } else if (r.state === 'in') {
    box.append(FS.el('p', 'hd live', `● Canlı ${r.clock}: ${r.home} ${r.hg} - ${r.ag} ${r.away}`));
    const lb = FS.liveBox(r);
    if (lb) box.append(lb);
  } else {
    const t = FS.tahmin(r);
    box.append(FS.el('p', 'hd', `🔮 Tahmin: ${FS.tahminAd(r, t.k)}` + (t.p != null ? ` (%${t.p})` : '')));
    if (r.pH != null) box.append(FS.el('p', 'sub', `Oranlar 1 ${FS.o2(r.oh)} · X ${FS.o2(r.od)} · 2 ${FS.o2(r.oa)}  →  1 %${r.pH} · X %${r.pD} · 2 %${r.pA}`));
    if (r.tags) box.append(FS.el('p', 'sub', r.tags.split('|').join(' · ')));
  }
  const rl = FS.refLine(r), hh = FS.h2hBox(r);
  if (rl) box.append(rl);
  if (hh) box.append(hh);
  const EK = FS.eksik(r);
  box.append(FS.eksikBox(r, EK), FS.oranTablo(EK && EK.adj ? { ...r, xgH: EK.adj.xgH, xgA: EK.adj.xgA, xgT: EK.adj.xgT } : r));
});

// Lig liderleri
dash.draw('liderler-kartlar', (box) => {
  const d = dash.data('liderler');
  box.replaceChildren();
  FS.state(box, 'liderler');
  if (d.status !== 'ok') { if (d.status === 'error') FS.msg(box, 'fs-err', 'Liderler yüklenemedi.'); return; }
  const fmt = (v) => (Number.isInteger(v) ? String(v) : FS.dec(v));
  box.append(...d3.groups(d.data, (r) => r.cat).map(([, list]) => {
    const c = FS.el('div', 'fs-lcard');
    const h = FS.el('h3', '', list[0].label); h.append(FS.el('small', '', list[0].unit));
    c.append(h);
    list.forEach((r) => {
      const row = FS.el('div', 'fs-lrow');
      row.append(FS.el('span', 'pos', r.pos), FS.badgeEl(r.team), FS.el('span', '', r.team), FS.el('span', 'val', fmt(r.value)));
      row.onclick = () => { dash.setParams({ team: r.team, mac: null }); FS.go('takim'); };
      c.append(row);
    });
    return c;
  }));
});

// Haftanın sürprizleri
dash.draw('surpriz-liste', (box) => {
  const d = dash.data('surpriz');
  box.replaceChildren();
  FS.state(box, 'surpriz');
  if (d.status !== 'ok') { if (d.status === 'error') FS.msg(box, 'fs-err', 'Sürprizler yüklenemedi.'); return; }
  if (!d.data.length) { FS.msg(box, 'fs-note', 'Son 7 günde büyük bir sürpriz yok.'); return; }
  box.append(...d.data.map((r) => {
    const c = FS.el('div', 'fs-scard');
    const top = FS.el('div', 'top'); top.append(FS.el('span', '', FS.date(r.date)), FS.el('span', '', '🤯'));
    const sc = FS.el('div', 'sc', `${r.home} ${r.hg}-${r.ag} ${r.away}`);
    const gap = FS.el('div', 'gap', `${r.winner} (${r.wRank}.) → ${r.loser} (${r.lRank}.) · ${r.gap} sıra fark`);
    c.append(top, sc, gap);
    return c;
  }));
});

// Ligleri karşılaştır
dash.draw('ligler-grafik', (el) => {
  const st = FS.state(el, 'ligler');
  el.replaceChildren();
  if (st !== 'ok') { if (st === 'error') FS.msg(el, 'fs-err', 'Lig karşılaştırması yüklenemedi.'); return; }
  const k = dash.params().ligmetrik || 'gpm', pct = k === 'homewin' || k === 'draws';
  const rows = dash.data('ligler').data.slice().sort((a, b) => b[k] - a[k]);
  const cur = FS.league();
  const W = el.clientWidth || 320, rowH = 26, m = { t: 2, r: 44, b: 2, l: 150 };
  const H = m.t + m.b + rowH * rows.length;
  const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => r[k]) || 1]).range([m.l, W - m.r]);
  const fmt = (v) => (pct ? '%' + v : FS.dec(v));
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Liglerin seçili ölçüte göre karşılaştırması');
  const g = svg.selectAll('g').data(rows).join('g').attr('transform', (d, i) => `translate(0,${m.t + i * rowH})`).style('cursor', 'pointer')
    .on('click', (ev, r) => { dash.setParams({ league: r.league, team: null, mac: null, rakip: null, hafta: '0' }); FS.go('fikstur'); });
  g.append('text').attr('class', 'lbl').attr('x', m.l - 8).attr('y', rowH / 2 + 4).attr('text-anchor', 'end').style('font-weight', (r) => (r.league === cur ? 700 : 400)).text((r) => `${r.flag} ${r.short}`);
  g.append('rect').attr('x', m.l).attr('y', 5).attr('height', rowH - 10).attr('rx', 4).attr('width', (r) => Math.max(2, x(r[k]) - m.l))
    .style('fill', (r) => (r.league === cur ? 'var(--pitch2)' : 'var(--cds-chart-muted)'));
  g.append('text').attr('class', 'val').attr('x', (r) => x(r[k]) + 6).attr('y', rowH / 2 + 4).text((r) => fmt(r[k]));
  g.on('pointerenter pointermove', (ev, r) => FS.tip(el, ev, `${r.league}\n${r.matches} maç · gol/maç ${FS.dec(r.gpm)} · kart/maç ${FS.dec(r.cardpm)}\nkorner/maç ${FS.dec(r.corpm)} · ev sahibi kazandı %${r.homewin} · beraberlik %${r.draws}`))
    .on('pointerleave', () => FS.untip(el));
});

// Puan durumu
dash.draw('tablo', (tb) => {
  const d = dash.data('tablo');
  tb.replaceChildren();
  if (d.status !== 'ok') {
    if (d.status === 'error') { const tr = tb.insertRow(); const td = tr.insertCell(); td.colSpan = 11; td.className = 'fs-err'; td.textContent = 'Puan durumu yüklenemedi.'; }
    return;
  }
  const sel = FS.first('team', 'team'), n = d.data.length;
  tb.append(...d.data.map((r) => {
    const tr = document.createElement('tr');
    tr.dataset.key = r.team;
    tr.className = [r.team === sel ? 'sel' : '', r.rank <= 4 ? 'z-top' : r.rank > n - 3 ? 'z-bot' : ''].join(' ').trim();
    const td = (v, cls) => { const c = FS.el('td', cls); if (v instanceof Node) c.append(v); else c.textContent = v; tr.append(c); };
    const rk = FS.el('span', '', String(r.rank));
    if (r.move) { const mv = FS.el('i', 'fs-mv ' + (r.move > 0 ? 'up' : 'dn'), (r.move > 0 ? '▲' : '▼') + Math.abs(r.move)); mv.title = `Canlı skorlarla ${Math.abs(r.move)} sıra ${r.move > 0 ? 'yükseldi' : 'düştü'}`; rk.append(mv); }
    td(rk, 'rk');
    const nm = FS.el('span'); nm.style.cssText = 'display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap';
    nm.append(FS.badgeEl(r.team), FS.el('span', '', r.team));
    if (r.live) {
      const [sc, clock, opp] = r.live.split('|'), [a, b] = sc.split('-').map(Number);
      const lv = FS.el('span', 'fs-tlive ' + (a > b ? 'w' : a < b ? 'l' : 'd'), `● ${sc}${clock ? ' · ' + clock : ''}`);
      lv.title = `Şu an oynuyor: ${r.team} ${a} - ${b} ${opp}`;
      nm.append(lv);
    }
    td(nm);
    td(r.p); td(r.w); td(r.d); td(r.l); td(r.gf); td(r.ga); td(r.gd); td(r.pts, 'pts'); td(FS.chips(r.form, true));
    tr.onclick = () => { dash.setParams({ team: r.team, mac: null }); FS.go('takim'); };
    return tr;
  }));
});

// Bugünün maçları
document.querySelectorAll('[data-bsira]').forEach((b) => b.addEventListener('click', () => dash.setParams({ bugunsira: b.dataset.bsira })));
dash.onData(() => {
  const k = dash.params().bugunsira || 'saat';
  document.querySelectorAll('[data-bsira]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.bsira === k)));
});

FS.status = (when, r, now) => {
  if (r.state === 'post') when.append(FS.el('span', 'st done', 'Bitti'));
  else if (r.state === 'in') when.append(FS.el('span', 'st live', '● ' + (r.clock || 'Oynanıyor')));
  else if (now >= r.ts + 115 * 60e3) when.append(FS.el('span', 'st done', 'Skor bekleniyor'));
  else if (now >= r.ts) when.append(FS.el('span', 'st live', '● Başladı'));
};

FS.GUNLER = ['Bugün', 'Yarın', '2 gün sonra'];
FS.gun = () => Math.max(0, Math.min(2, +dash.params().gun || 0));
FS.tum = () => dash.params().gun === 't';
FS.gunAd = (day) => { const k = [-1, 0, 1, 2].find((i) => FS.dayOf(i) === day); return k == null ? '' : ['Dün', ...FS.GUNLER][k + 1]; };
FS.dayLbl = (d, o) => new Intl.DateTimeFormat('tr-TR', Object.assign({ day: 'numeric', month: 'long', weekday: 'long', timeZone: 'UTC' }, o || {})).format(new Date(d + 'T00:00:00Z'));

dash.draw('gun-sec', (box) => {
  const cur = FS.tum() ? -1 : FS.gun();
  const all = FS.el('button', '');
  all.type = 'button';
  all.setAttribute('aria-pressed', String(cur === -1));
  all.append(FS.el('span', 'g', 'Tümü'), FS.el('span', 'd', 'dün + 3 gün'));
  all.onclick = () => dash.setParams({ gun: 't' });
  box.replaceChildren(all, ...FS.GUNLER.map((t, i) => {
    const b = FS.el('button', '');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(i === cur));
    b.append(FS.el('span', 'g', t), FS.el('span', 'd', FS.dayLbl(FS.dayOf(i), { month: 'short', weekday: 'short' })));
    b.onclick = () => dash.setParams({ gun: String(i) });
    return b;
  }));
});

dash.draw('bugun-gun', (el) => {
  const i = FS.gun(), s = { month: 'long', weekday: undefined };
  el.textContent = FS.tum() ? `Tüm maçlar · ${FS.dayLbl(FS.dayOf(-1), s)} – ${FS.dayLbl(FS.dayOf(2), s)}` : FS.GUNLER[i] + ' · ' + FS.dayLbl(FS.dayOf(i));
});

dash.draw('bugun-ozet', (box) => {
  const d = dash.data('bugun');
  box.replaceChildren();
  FS.state(box, 'bugun');
  if (d.status !== 'ok' || !d.data.length) return;
  const rows = d.data, mx = (f) => rows.filter((r) => f(r) != null).sort((a, b) => f(b) - f(a))[0];
  const fav = mx((r) => (r.pH == null ? null : Math.max(r.pH, r.pA)));
  const ust = mx((r) => r.pO25 ?? r.o25);
  const alt = mx((r) => (r.pO25 == null ? null : -r.pO25));
  const pill = (ico, k, v, s) => { const p = FS.el('div', 'fs-hl'); p.append(FS.el('span', 'ico', ico), FS.el('span', 'k', k), FS.el('span', 'v', v), FS.el('span', 's', s)); return p; };
  box.append(pill('📅', 'Maç sayısı', String(rows.length), [...new Set(rows.map((r) => r.short))].length + ' ligde'));
  const done = rows.filter((r) => r.favHit);
  if (done.length) box.append(pill('✅', 'Biten maçlarda favori', `${done.filter((r) => r.favHit === 'evet').length} / ${done.length}`, 'maçta kazandı'));
  if (fav) { const h = fav.pH >= fav.pA; box.append(pill('💪', 'En net favori', (h ? fav.home : fav.away) + ' %' + Math.max(fav.pH, fav.pA), fav.key)); }
  if (ust) box.append(pill('🔥', 'En güçlü 2.5 gol üst', '%' + (ust.pO25 ?? ust.o25), ust.key));
  if (alt && alt !== ust) box.append(pill('🧊', 'En düşük gol beklentisi', '2.5 gol üst %' + alt.pO25, alt.key));
});

// Oynanan ve biten maçların istatistikleri (ESPN): topla oynama, şut, korner, kart, faul ve goller
FS.has = (v) => v !== '' && v != null;
FS.liveHit = (r, tur) => (r.state !== 'post' || !FS.has(r.hcor) ? '' : tur === 'korner' ? (+r.hcor + +r.acor >= 10 ? 'evet' : 'hayır') : (+r.hyc + +r.ayc + +r.hrc + +r.arc >= 5 ? 'evet' : 'hayır'));
FS.liveBox = (r, compact) => {
  if ((r.state !== 'in' && r.state !== 'post') || (!FS.has(r.hpos) && !FS.has(r.hsh) && !r.olay)) return null;
  const box = FS.el('div', 'fs-ls' + (compact ? ' sm' : '') + (r.state === 'in' ? ' live' : ''));
  const n = (v) => (FS.has(v) ? +v : 0), pct = (v) => '%' + Math.round(v);
  box.append(FS.el('div', 'hd', r.state === 'in' ? `📊 Canlı istatistik · ${r.clock || ''}` : '📊 Maç istatistiği'));
  const rows = [
    ['Topla oynama', n(r.hpos), n(r.apos), pct],
    ['Şut', n(r.hsh), n(r.ash)],
    ['İsabetli şut', n(r.hsot), n(r.asot)],
    ['Direkten dönen', n(r.hwd), n(r.awd)],
    ['Korner', n(r.hcor), n(r.acor)],
    ['Sarı kart', n(r.hyc), n(r.ayc)],
    ['Kırmızı kart', n(r.hrc), n(r.arc)],
    ['Faul', n(r.hfl), n(r.afl)],
  ].filter(([k, a, b]) => !['Kırmızı kart', 'Topla oynama', 'Faul', 'Direkten dönen'].includes(k) || a + b > 0);
  const fmt = (f, v) => (f ? f(v) : String(v));
  if (compact) {
    box.append(FS.el('div', 'ln', rows.filter(([k]) => k !== 'Faul').map(([k, a, b, f]) => `${k} ${fmt(f, a)}-${fmt(f, b)}`).join(' · ')));
  } else {
    const t = FS.el('div', 'rows');
    rows.forEach(([k, a, b, f]) => {
      const row = FS.el('div', 'r'), tot = a + b || 1;
      const bar = FS.el('span', 'cmp'), ia = FS.el('i', 'a'), ib = FS.el('i', 'b');
      ia.style.width = (100 * a) / tot + '%';
      ib.style.width = (100 * b) / tot + '%';
      bar.append(ia, ib);
      row.append(FS.el('b', a > b ? 'up' : '', fmt(f, a)), FS.el('span', 'k', k), FS.el('b', b > a ? 'up' : '', fmt(f, b)), bar);
      t.append(row);
    });
    box.append(t);
  }
  if (r.olay) {
    const ico = { G: ['⚽', ''], P: ['⚽', ' (pen.)'], O: ['⚽', ' (k.k.)'], Y: ['🟨', ''], R: ['🟥', ''] };
    const ev = FS.el('div', 'ev');
    r.olay.split('|').filter(Boolean).forEach((x) => {
      const [clk, k, who, w] = x.split('~');
      if (compact && k === 'Y') return;
      const [sym, extra] = ico[k] || ['•', ''];
      ev.append(FS.el('span', 'e ' + (w === 'a' ? 'aw' : 'hm'), `${sym} ${clk} ${who}${extra}`));
    });
    if (ev.childNodes.length) box.append(ev);
  }
  return box;
};

dash.draw('bugun-kartlar', (box) => {
  const d = dash.data('bugun');
  box.replaceChildren();
  FS.state(box, 'bugun');
  if (d.status !== 'ok') { if (d.status === 'error') FS.msg(box, 'fs-err', 'Bugünün maçları yüklenemedi.'); return; }
  if (!d.data.length) { FS.msg(box, 'fs-note', (FS.tum() ? 'Önümüzdeki 3 günde' : FS.GUNLER[FS.gun()] + ' için') + ' takip edilen liglerde maç görünmüyor.'); return; }
  const now = Date.now(), pc = (v) => (v == null ? '—' : '%' + v);
  let rows = d.data;
  const gor = dash.params().gorunum === 'kart' ? 'kart' : 'liste';
  const tg = FS.el('div', 'fs-gorunum fs-seg');
  tg.setAttribute('role', 'group'); tg.setAttribute('aria-label', 'Görünüm');
  [['liste', '☰ Liste'], ['kart', '▦ Kartlar']].forEach(([k, l]) => { const b = FS.el('button', '', l); b.type = 'button'; b.setAttribute('aria-pressed', String(k === gor)); b.onclick = () => dash.setParams({ gorunum: k }); tg.append(b); });
  box.append(tg);
  const ml = dash.params().maclig || '';
  if (ml) {
    const L = FS.LEAGUES.find(([n]) => n === ml) || [ml, '⚽', ml];
    const fb = FS.el('div', 'fs-filt');
    fb.append(FS.el('span', '', `${L[1]} Yalnızca ${L[2]} maçları`));
    const x = FS.el('button', 'fs-btn', 'Tüm ligleri göster ✕'); x.type = 'button'; x.onclick = () => dash.setParams({ maclig: '' });
    fb.append(x);
    box.append(fb);
    rows = rows.filter((r) => r.league === ml);
    if (!rows.length) {
      const e = FS.el('div', 'fs-note fs-filt0');
      e.append(document.createTextNode(`${L[2]} için bu günlerde maç yok. `));
      if (!FS.CUPS.has(ml)) { const t = FS.el('button', 'fs-btn', 'Puan durumunu aç'); t.type = 'button'; t.onclick = () => { dash.setParams({ league: ml, maclig: '' }); FS.go('tablo'); }; e.append(t); }
      box.append(e);
      return;
    }
  }
  if (gor === 'liste') { box.append(FS.macListe(rows, now)); return; }
  const grp = FS.tum() && (dash.params().bugunsira || 'saat') === 'saat';
  let lastDay = null;
  box.append(...rows.flatMap((r) => {
    const hd = [];
    if (grp && r.day !== lastDay) {
      lastDay = r.day;
      const n = rows.filter((x) => x.day === r.day).length;
      const h = FS.el('h3', 'fs-gunhd');
      h.append(FS.el('span', 'g', FS.gunAd(r.day)), FS.el('span', 'd', FS.dayLbl(r.day)), FS.el('span', 'n', n + ' maç'));
      hd.push(h);
    }
    return [...hd, FS.todayCard(r, now, pc)];
  }));
});
FS.todayCard = (r, now, pc) => {
  {
    const b = FS.el('button', 'fs-today'), dl = FS.gunAd(r.day);
    b.type = 'button';
    b.title = 'Bu maçın istatistiklerini aç';
    const when = FS.el('div', 'when');
    when.append(FS.el('span', 'lg', `${r.flag} ${r.short}`), FS.el('span', 'tm', (FS.tum() && dl ? dl + ' ' : '') + r.time));
    FS.status(when, r, now);
    const side = (name, rank, form, rec, recLbl, g, og) => {
      const s = FS.el('div', 'side');
      const top = FS.el('div', 'nm');
      top.append(FS.badgeEl(name), FS.el('span', 'n', name), FS.el('span', 'rk', rank ? rank + '.' : ''));
      if (g != null) top.append(FS.el('span', 'sc' + (r.state === 'post' && g < og ? ' lose' : ''), String(g)));
      const sub = FS.el('div', 'sub');
      sub.append(FS.chips(form, true));
      s.append(top, sub);
      return s;
    };
    const teams = FS.el('div', 'teams');
    teams.append(side(r.home, r.hRank, r.hForm, r.homeRec, 'iç saha', r.hg, r.ag), side(r.away, r.aRank, r.aForm, r.awayRec, 'dış saha', r.ag, r.hg));
    const prob = FS.el('div', 'prob');
    if (r.pH != null) {
      [['1', r.pH, 'h', r.oh], ['X', r.pD, 'd', r.od], ['2', r.pA, 'a', r.oa]].forEach(([l, v, c, o]) => {
        const seg = FS.el('span', 'seg ' + c, `${l} %${v}`);
        if (+o > 1) seg.append(FS.el('small', 'od', FS.oran(o)));
        seg.style.flexGrow = String(Math.max(v, 12));
        prob.append(seg);
      });
    } else prob.append(FS.el('span', 'seg none', 'Oran yok'));
    const stats = FS.el('div', 'stats');
    const stat = (k, v, s, pct) => {
      const t = FS.el('div', 'st');
      t.append(FS.el('span', 'k', k), FS.el('span', 'v', v));
      if (pct != null) { const m = FS.el('span', 'meter'); const f = FS.el('i'); f.style.width = Math.min(100, pct) + '%'; f.className = pct >= 58 ? 'hi' : pct <= 45 ? 'lo' : ''; m.append(f); t.append(m); }
      t.append(FS.el('span', 's', s));
      return t;
    };
    stats.append(
      stat('Gol beklentisi', `${FS.dec(r.xgH)}–${FS.dec(r.xgA)}`, `toplam ${FS.dec(r.xgT)}`),
      stat('2.5 gol üst', pc(r.pO25), (+r.ov > 1 ? `oran Ü ${FS.oran(r.ov)}${+r.un > 1 ? ' · A ' + FS.oran(r.un) : ''} · ` : '') + `sezonda ${pc(r.o25)}`, r.pO25 ?? r.o25),
      stat('KG var', pc(r.btts), 'sezonda', r.btts),
    );
    b.append(when, teams, prob, stats);
    { const ec = FS.ekChip(r); if (ec) b.append(ec); }
    const lb = FS.liveBox(r);
    if (lb) b.append(lb);
    if (r.state === 'post') {
      const rs = FS.el('div', 'tags');
      if (r.favHit) rs.append(FS.el('span', 'tag ' + (r.favHit === 'evet' ? 'ok' : 'no'), r.favHit === 'evet' ? '✓ Favori kazandı' : '✗ Favori kazanamadı'));
      rs.append(FS.el('span', 'tag res', r.overHit === 'evet' ? '2.5 gol üst bitti' : '2.5 gol alt bitti'));
      b.append(rs);
    }
    if (r.tags) { const tg = FS.el('div', 'tags'); r.tags.split('|').forEach((t) => tg.append(FS.el('span', 'tag' + (t.startsWith('2.5 gol üst') ? ' hot' : t.startsWith('2.5 gol alt') ? ' cold' : ''), t))); b.append(tg); }
    b.onclick = () => FS.detay(r);
    return b;
  }
};

// Favoriler: üç günün en net favorileri; Kazanır, Gol, Korner ve Kart başlıklarında
FS.FAVTUR = {
  kazan: { ad: 'Kazanır', ico: '🏆', val: (r) => r.favP, ok: (r) => r.favP != null && r.favP >= 50, max: 100 },
  gol: { ad: 'Gol', ico: '⚽', val: (r) => r.pO25 ?? r.o25, ok: (r) => (r.pO25 ?? r.o25) != null && (r.pO25 ?? r.o25) >= 55, max: 100 },
  korner: { ad: 'Korner', ico: '🚩', val: (r) => r.xcT, ok: (r) => r.xcT > 0, max: 15, top: 6 },
  kart: { ad: 'Kart', ico: '🟨', val: (r) => r.xkT, ok: (r) => r.xkT > 0, max: 8, top: 6 },
};
FS.favTur = () => (FS.FAVTUR[dash.params().favtur] ? dash.params().favtur : 'kazan');
FS.favRows = (rows, tur) => {
  const T = FS.FAVTUR[tur], out = [];
  [0, 1, 2].forEach((off) => {
    const L = rows.filter((r) => r.off === off && T.ok(r)).sort((a, b) => T.val(b) - T.val(a) || a.ts - b.ts);
    out.push(...(T.top ? L.slice(0, T.top) : L));
  });
  return out;
};
FS.more = (r, a, b) => (r[a] >= r[b] ? r.home : r.away);

dash.draw('favori-tur', (box) => {
  const cur = FS.favTur();
  box.replaceChildren(...Object.entries(FS.FAVTUR).map(([k, T]) => {
    const b = FS.el('button', '', `${T.ico} ${T.ad}`);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(k === cur));
    b.onclick = () => dash.setParams({ favtur: k });
    return b;
  }));
});

dash.draw('favori-ozet', (box) => {
  const d = dash.data('favoriler');
  box.replaceChildren();
  FS.state(box, 'favoriler');
  if (d.status !== 'ok' || !d.data.length) return;
  const tur = FS.favTur(), rows = FS.favRows(d.data, tur);
  if (!rows.length) return;
  const pill = (ico, k, v, s) => { const p = FS.el('div', 'fs-hl'); p.append(FS.el('span', 'ico', ico), FS.el('span', 'k', k), FS.el('span', 'v', v), FS.el('span', 's', s)); return p; };
  const top = (f) => [...rows].sort((a, b) => f(b) - f(a))[0], g = (r) => FS.GUNLER[r.off];
  if (tur === 'kazan') {
    box.append(pill('⭐', 'Favori sayısı', String(rows.length), FS.GUNLER.map((x, i) => `${x.toLowerCase()} ${rows.filter((r) => r.off === i).length}`).join(' · ')));
    const t = top((r) => r.favP);
    box.append(pill('💪', 'En güçlü favori', `${t.fav} %${t.favP}`, `${g(t)} · ${t.opp} karşısında`));
    const dep = rows.filter((r) => r.side === 'dep').sort((a, b) => b.favP - a.favP)[0];
    if (dep) box.append(pill('✈️', 'Deplasmanda en güçlü', `${dep.fav} %${dep.favP}`, `${g(dep)} · ${dep.opp} deplasmanı`));
    const done = rows.filter((r) => r.favHit);
    if (done.length) box.append(pill('✅', 'Biten maçlarda', `${done.filter((r) => r.favHit === 'evet').length} / ${done.length}`, 'favori kazandı'));
  } else if (tur === 'gol') {
    const t = top((r) => r.pO25 ?? r.o25), x = top((r) => r.xgT), k = top((r) => r.btts ?? 0);
    box.append(pill('🔥', 'En güçlü 2.5 gol üst', '%' + (t.pO25 ?? t.o25), `${g(t)} · ${t.key}`));
    box.append(pill('⚽', 'En yüksek gol beklentisi', FS.dec(x.xgT) + ' gol', `${g(x)} · ${x.key}`));
    if (k.btts != null) box.append(pill('🤝', 'Karşılıklı gol eğilimi', '%' + k.btts, `${g(k)} · ${k.key}`));
    const done = rows.filter((r) => r.overHit);
    if (done.length) box.append(pill('✅', 'Biten maçlarda', `${done.filter((r) => r.overHit === 'evet').length} / ${done.length}`, '2.5 gol üst bitti'));
  } else if (tur === 'korner') {
    const t = top((r) => r.xcT), s = top((r) => Math.max(r.xcH, r.xcA)), c = top((r) => r.c95 ?? 0);
    box.append(pill('🚩', 'En çok korner beklenen', FS.dec(t.xcT) + ' korner', `${g(t)} · ${t.key}`));
    box.append(pill('💪', 'Korner favorisi', `${FS.more(s, 'xcH', 'xcA')} ${FS.dec(Math.max(s.xcH, s.xcA))}`, `${g(s)} · ${s.key}`));
    if (c.c95 != null) box.append(pill('📈', '10+ korner eğilimi', '%' + c.c95, `${g(c)} · ${c.key}`));
  } else {
    const t = top((r) => r.xkT), s = top((r) => Math.max(r.xkH, r.xkA)), c = top((r) => r.k45 ?? 0);
    box.append(pill('🟨', 'En sert maç', FS.dec(t.xkT) + ' kart', `${g(t)} · ${t.key}`));
    box.append(pill('😠', 'En çok kart görecek', `${FS.more(s, 'xkH', 'xkA')} ${FS.dec(Math.max(s.xkH, s.xkA))}`, `${g(s)} · ${s.key}`));
    if (c.k45 != null) box.append(pill('📈', '5+ kart eğilimi', '%' + c.k45, `${g(c)} · ${c.key}`));
  }
});

dash.draw('favori-liste', (box) => {
  const d = dash.data('favoriler');
  box.replaceChildren();
  FS.state(box, 'favoriler');
  if (d.status !== 'ok') { if (d.status === 'error') FS.msg(box, 'fs-err', 'Favoriler yüklenemedi.'); return; }
  const tur = FS.favTur(), T = FS.FAVTUR[tur], all = FS.favRows(d.data, tur);
  if (!all.length) { FS.msg(box, 'fs-note', 'Önümüzdeki üç günde bu başlıkta öne çıkan maç yok.'); return; }
  const now = Date.now(), pc = (v) => (v == null ? '—' : '%' + v), D = FS.dec;
  [0, 1, 2].forEach((off) => {
    const rows = all.filter((r) => r.off === off);
    const g = FS.el('div', 'fg');
    const h = FS.el('h3', '');
    h.append(FS.el('span', 'g', FS.GUNLER[off]), FS.el('span', 'd', FS.dayLbl(FS.dayOf(off))), FS.el('span', 'n', rows.length ? rows.length + ' maç' : 'maç yok'));
    g.append(h);
    rows.forEach((r) => {
      const hit = tur === 'kazan' ? r.favHit : tur === 'gol' ? r.overHit : FS.liveHit(r, tur);
      const b = FS.el('button', 'fr' + (hit === 'evet' ? ' hit' : hit === 'hayır' ? ' miss' : ''));
      b.type = 'button';
      b.title = 'Bu maçın istatistiklerini aç';
      const v = T.val(r), pct = FS.el('div', 'pc');
      const bar = FS.el('span', 'bar'), fill = FS.el('i');
      const w = Math.min(100, (100 * v) / T.max);
      fill.style.width = w + '%';
      fill.className = w >= 65 ? 'hi' : w >= 55 ? 'md' : '';
      bar.append(fill);
      pct.append(FS.el('b', '', tur === 'kazan' || tur === 'gol' ? '%' + v : D(v)), FS.el('small', '', { kazan: 'kazanma', gol: '2.5 gol üst', korner: 'korner', kart: 'kart' }[tur]), bar);
      const who = FS.el('div', 'who');
      const nm = FS.el('div', 'nm');
      if (tur === 'kazan') {
        nm.append(FS.badgeEl(r.fav), FS.el('span', 'n', r.fav), FS.el('span', 'rk', r.favRank ? r.favRank + '.' : ''), FS.el('span', 'vs', r.side === 'ev' ? 'evinde' : 'deplasmanda'), FS.el('span', 'op', r.opp + (r.oppRank ? ` (${r.oppRank}.)` : '')));
      } else {
        const lead = tur === 'gol' ? FS.more(r, 'xgH', 'xgA') : tur === 'korner' ? FS.more(r, 'xcH', 'xcA') : FS.more(r, 'xkH', 'xkA');
        const tm = (t) => { const s = FS.el('span', 'n' + (t === lead ? '' : ' dim'), t); return s; };
        nm.append(FS.badgeEl(r.home), tm(r.home), FS.el('span', 'op', '–'), tm(r.away), FS.badgeEl(r.away));
      }
      const sub = FS.el('div', 'sub');
      sub.append(FS.el('span', 'lg', `${r.flag} ${r.short}`), FS.el('span', 'tm', r.time));
      FS.status(sub, r, now);
      const ex = FS.el('div', 'ex');
      const chip = (t, on) => ex.append(FS.el('span', 'x' + (on ? ' on' : ''), t));
      if (tur === 'kazan') {
        chip(`⚽ 2.5 gol üst ${pc(r.pO25 ?? r.o25)}`, (r.pO25 ?? r.o25) >= 55);
        chip(`🎯 gol ${D(r.xgH)}–${D(r.xgA)}`);
        chip(`🚩 korner ${D(r.xcT)}`, r.xcT >= 10.5);
        chip(`🟨 kart ${D(r.xkT)}`, r.xkT >= 5);
      } else if (tur === 'gol') {
        chip(`🎯 gol beklentisi ${D(r.xgH)}–${D(r.xgA)} (toplam ${D(r.xgT)})`);
        chip(`🤝 KG var ${pc(r.btts)}`, r.btts >= 60);
        chip(`📅 sezonda 2.5 gol üst ${pc(r.o25)}`);
      } else if (tur === 'korner') {
        chip(`🚩 ${r.home} ${D(r.xcH)} · ${r.away} ${D(r.xcA)}`);
        chip(`📈 10+ korner ${pc(r.c95)} maçta`, r.c95 >= 55);
      } else {
        chip(`🟨 ${r.home} ${D(r.xkH)} · ${r.away} ${D(r.xkA)}`);
        chip(`📈 5+ kart ${pc(r.k45)} maçta`, r.k45 >= 50);
      }
      who.append(nm, sub, ex);
      const lb = FS.liveBox(r, true);
      if (lb) who.append(lb);
      const end = FS.el('div', 'end');
      if (r.hg != null) end.append(FS.el('span', 'sc', `${r.hg}-${r.ag}`));
      if (tur === 'kazan' && r.favHit) end.append(FS.el('span', 'tag ' + (r.favHit === 'evet' ? 'ok' : 'no'), r.favHit === 'evet' ? '✓ Kazandı' : '✗ Kazanamadı'));
      else if (tur === 'gol' && r.overHit) end.append(FS.el('span', 'tag ' + (r.overHit === 'evet' ? 'ok' : 'no'), r.overHit === 'evet' ? '✓ 2.5 gol üst' : '✗ 2.5 gol alt'));
      else if (hit && (tur === 'korner' || tur === 'kart')) { const n = tur === 'korner' ? +r.hcor + +r.acor : +r.hyc + +r.ayc + +r.hrc + +r.arc; end.append(FS.el('span', 'tag ' + (hit === 'evet' ? 'ok' : 'no'), `${hit === 'evet' ? '✓' : '✗'} ${n} ${tur}`)); }
      else if (tur === 'kazan' && r.odds) end.append(FS.el('span', 'od', 'oran ' + (+r.odds).toFixed(2).replace('.', ',')));
      b.append(pct, who, end);
      b.onclick = () => FS.detay(r);
      g.append(b);
    });
    box.append(g);
  });
});

// Başlıktaki canlı skor tablosu: oynanan maçlar, yoksa sıradakiler
dash.draw('hero-canli', (box) => {
  const d = dash.data('canli');
  box.replaceChildren();
  const rows = d.status === 'ok' ? d.data : [];
  const live = rows.filter((r) => r.grp === 'canli'), soon = rows.filter((r) => r.grp === 'yakin');
  const list = (live.length ? live : soon).slice(0, 5);
  const hd = FS.el('div', 'hd');
  hd.append(FS.el('span', 'dot' + (live.length ? ' on' : ''), ''), FS.el('b', '', live.length ? `Şu an canlı · ${live.length} maç` : soon.length ? 'Sıradaki maçlar' : d.status === 'ok' ? 'Şu an maç yok' : 'Skorlar yükleniyor…'));
  box.append(hd);
  list.forEach((r) => {
    const b = FS.el('button', 'm');
    b.type = 'button';
    b.title = 'Maç penceresini aç';
    b.onclick = () => FS.detay(r);
    const on = r.grp === 'canli';
    b.append(FS.el('span', 'lg', r.flag), FS.el('span', 't', r.home), FS.el('span', 's' + (on ? '' : ' pre'), on ? `${r.hg ?? 0}-${r.ag ?? 0}` : r.time), FS.el('span', 't a', r.away), FS.el('span', 'c', on ? r.clock : ''));
    box.append(b);
  });
  const more = FS.el('button', 'more', live.length ? 'Tüm canlı maçlar, oranlar ve fikirler →' : 'Günün maçları →');
  more.type = 'button';
  more.onclick = () => FS.go(live.length ? 'canli' : 'bugun');
  box.append(more);
});

// Canlı bölümü: oynanan maçlar, o anki oranlar ve fikirler
FS.liveOdds = (r) => {
  const b = FS.el('div', 'fs-lo');
  b.append(FS.el('div', 'hd', '💱 O anki oranlar'));
  const o2 = (v) => (+v).toFixed(2).replace('.', ',');
  if (+r.lh > 0) {
    const g = FS.el('div', 'g');
    [['1', r.lh, r.lpH, r.pH], ['X', r.ld, r.lpD, r.pD], ['2', r.la, r.lpA, r.pA]].forEach(([l, o, p, p0]) => {
      const c = FS.el('div', 'c');
      const ch = p0 == null || p == null ? '' : p - p0;
      c.append(FS.el('span', 'l', l), FS.el('b', '', o2(o)), FS.el('span', 'p', '%' + p), FS.el('span', 'ch' + (ch > 0 ? ' up' : ch < 0 ? ' dn' : ''), ch === '' ? '' : `maç öncesi %${p0}`));
      g.append(c);
    });
    b.append(g);
  } else b.append(FS.el('p', 'off', '1 / X / 2 oranları şu an kapalı (gol, tehlikeli atak ya da VAR sırasında kısa süre kapanır).'));
  if (+r.lov > 0) b.append(FS.el('div', 'tot', `Toplam ${String(r.lline).replace('.', ',')} gol · Üst ${o2(r.lov)} · Alt ${o2(r.lun)} · üst olasılığı %${r.lpO}`));
  return b;
};
// Maç öncesi düşünce ve şu anki durum yan yana
FS.preNow = (r) => {
  const b = FS.el('div', 'fs-pn');
  b.append(FS.el('div', 'hd', '🔮 Maç öncesi düşünce → şimdi'));
  const t = FS.tahmin(r), hg = +r.hg || 0, ag = +r.ag || 0, cur = hg > ag ? '1' : hg < ag ? '2' : 'X';
  const m = Math.max(1, +r.dk || 1), left = Math.max(0, 90 - m), n = (v) => (FS.has(v) ? +v : 0);
  const gidis = (v, e) => v + left * (e ? 0.5 * (v / m) + 0.5 * (e / 90) : v / m);
  const head = FS.el('p', 'tp');
  head.append(FS.el('b', '', `Tahmin: ${FS.tahminAd(r, t.k)}` + (t.p != null ? ` (%${t.p})` : '')), FS.el('span', 'st ' + (t.k === cur ? 'ok' : 'no'), t.k === cur ? '✓ şu an tutuyor' : '✗ şu an tutmuyor'));
  b.append(head);
  const tb = FS.el('div', 'tb');
  tb.append(FS.el('span', 'h', ''), FS.el('span', 'h', 'Maç öncesi'), FS.el('span', 'h', 'Şimdi'), FS.el('span', 'h', 'Bu gidişle'));
  const row = (k, pre, now, go, ok) => { tb.append(FS.el('span', 'k', k), FS.el('span', 'v', pre), FS.el('span', 'v now', now), FS.el('span', 'v' + (ok == null ? '' : ok ? ' ok' : ' no'), go)); };
  const pct = (v) => (v == null ? '—' : '%' + v);
  if (r.pH != null) {
    const wk = t.k === '1' ? ['pH', 'lpH'] : t.k === '2' ? ['pA', 'lpA'] : ['pD', 'lpD'];
    row(`Tahminin şansı (${t.k})`, pct(r[wk[0]]), pct(r[wk[1]]), r[wk[1]] == null ? 'oran kapalı' : r[wk[1]] >= r[wk[0]] ? 'arttı' : 'azaldı', r[wk[1]] == null ? null : r[wk[1]] >= r[wk[0]]);
  }
  const g = hg + ag, gp = gidis(g, r.xgT);
  row('⚽ Toplam gol', FS.dec(r.xgT), String(g), '~' + FS.dec(FS.r1(gp)), null);
  const po = r.pO25 ?? r.o25;
  if (po != null) row('🔥 2.5 gol üst', pct(po), g > 2 ? 'tuttu' : (+r.lline === 2.5 && r.lpO != null ? pct(r.lpO) : `${3 - g} gol lazım`), g > 2 ? '✓' : gp >= 2.6 ? 'olası' : 'zor', g > 2 ? true : gp >= 2.6);
  const c = n(r.hcor) + n(r.acor), cp = gidis(c, r.xcT);
  row('🚩 Korner', FS.dec(r.xcT), String(c), '~' + FS.dec(FS.r1(cp)), (r.c95 ?? 0) >= 50 || r.xcT >= 10 ? cp >= 10 : cp < 10);
  const k = n(r.hyc) + n(r.ayc) + n(r.hrc) + n(r.arc), kp = gidis(k, r.xkT);
  row('🟨 Kart', FS.dec(r.xkT), String(k), '~' + FS.dec(FS.r1(kp)), (r.k45 ?? 0) >= 50 || r.xkT >= 5 ? kp >= 5 : kp < 5);
  b.append(tb);
  if (r.tags) { const tg = FS.el('div', 'tags'); r.tags.split('|').forEach((x) => tg.append(FS.el('span', 'tag', x))); b.append(tg); }
  b.append(FS.el('p', 'dis', 'Yeşil: maç öncesi düşünce şu an tutuyor; kırmızı: tutmuyor. "Bu gidişle" mevcut tempo ile maç öncesi beklentinin karışımıdır.'));
  return b;
};
// Maç öncesi fikirler: oranlar, gol / korner / kart beklentisi, form; her biri için şu an tutuyor mu
FS.preIdeas = (r) => {
  const b = FS.el('div', 'fs-fk pre');
  b.append(FS.el('div', 'hd', '🔮 Maç öncesi fikirler'));
  const ul = FS.el('ul', '');
  const live = r.state === 'in' || r.state === 'post', hg = +r.hg || 0, ag = +r.ag || 0, g = hg + ag, n = (v) => (FS.has(v) ? +v : 0);
  const add = (t, ok) => { const li = FS.el('li', ok == null || !live ? '' : ok ? 'ok' : 'no'); li.append(document.createTextNode(t)); if (ok != null && live) li.append(FS.el('span', 'st', ok ? ' · şu an tutuyor' : ' · şu an tutmuyor')); ul.append(li); };
  const t = FS.tahmin(r), cur = hg > ag ? '1' : hg < ag ? '2' : 'X';
  if (r.pH != null) add(`🎯 Favori: ${FS.tahminAd(r, t.k)} (%${t.p}). Oranlar 1 ${FS.o2(r.oh)} · X ${FS.o2(r.od)} · 2 ${FS.o2(r.oa)} → 1 %${r.pH} · X %${r.pD} · 2 %${r.pA}.`, t.k === cur);
  else add(`🎯 Oran yoktu; form eğilimi: ${FS.tahminAd(r, t.k)}.`, t.k === cur);
  const po = r.pO25 ?? r.o25;
  add(`⚽ Gol beklentisi ${FS.dec(r.xgH)} – ${FS.dec(r.xgA)} (toplam ${FS.dec(r.xgT)}); 2.5 gol üst olasılığı ${po != null ? '%' + po : '—'}, ${po != null && po >= 50 ? 'üst' : 'alt'} eğilimi.`, po == null ? null : po >= 50 ? g > 2 : g <= 2);
  if (r.btts != null) add(`🤝 Karşılıklı gol: iki takımın maçlarında %${r.btts}; ${r.btts >= 55 ? 'KG var' : 'KG yok'} eğilimi.`, r.btts >= 55 ? hg > 0 && ag > 0 : !(hg > 0 && ag > 0));
  const c = n(r.hcor) + n(r.acor), cUp = (r.c95 ?? 0) >= 50 || r.xcT >= 10;
  add(`🚩 Korner beklentisi ${FS.dec(r.xcH)} – ${FS.dec(r.xcA)} (toplam ${FS.dec(r.xcT)}); 10+ korner ${r.c95 != null ? '%' + r.c95 : '—'}.`, FS.has(r.hcor) ? (cUp ? c >= 10 || (r.state === 'in' && c + (90 - (+r.dk || 0)) * (c / Math.max(1, +r.dk || 1)) >= 10) : c < 10) : null);
  const k = n(r.hyc) + n(r.ayc) + n(r.hrc) + n(r.arc), kUp = (r.k45 ?? 0) >= 50 || r.xkT >= 5;
  add(`🟨 Kart beklentisi ${FS.dec(r.xkH)} – ${FS.dec(r.xkA)} (toplam ${FS.dec(r.xkT)}); 5+ kart ${r.k45 != null ? '%' + r.k45 : '—'}.`, FS.has(r.hyc) ? (kUp ? k >= 5 || (r.state === 'in' && k + (90 - (+r.dk || 0)) * (k / Math.max(1, +r.dk || 1)) >= 5) : k < 5) : null);
  add(`📋 Sıra ve form: ${r.home} ${r.hRank ? r.hRank + '.' : ''} (${r.hForm || '—'}, iç saha ${r.homeRec}) · ${r.away} ${r.aRank ? r.aRank + '.' : ''} (${r.aForm || '—'}, deplasman ${r.awayRec}).`, null);
  if (r.tags) add('🏷️ ' + r.tags.split('|').join(' · ') + '.', null);
  b.append(ul, FS.el('p', 'dis', 'Maçtan önce oranlar ve iki takımın bu sezonki maçlarından çıkarılmıştı; yeşil şu an tutanlar, kırmızı tutmayanlar.'));
  return b;
};
FS.ideas = (r) => {
  const b = FS.el('div', 'fs-fk');
  b.append(FS.el('div', 'hd', '💡 Şu anki fikirler'));
  const ul = FS.el('ul', '');
  (r.fikir || '').split('|').filter(Boolean).forEach((t) => ul.append(FS.el('li', '', t)));
  b.append(ul, FS.el('p', 'dis', 'Canlı istatistik ve oranlardan otomatik çıkarılır; kesin sonuç değildir.'));
  return b;
};

dash.draw('canli-say', (el) => {
  const d = dash.data('canli'), n = d.status === 'ok' ? d.data.filter((r) => r.grp === 'canli').length : 0;
  el.textContent = n ? String(n) : '';
  el.hidden = !n;
  // Canlı maç yokken kırmızı işaret siyaha döner
  document.querySelectorAll('.fs-ldot').forEach((x) => x.classList.toggle('on', !!n));
});
dash.draw('canli-dot', (el) => {
  const d = dash.data('canli');
  el.classList.toggle('on', d.status === 'ok' && d.data.some((r) => r.grp === 'canli'));
});

dash.draw('canli-liste', (box) => {
  const d = dash.data('canli');
  box.replaceChildren();
  FS.state(box, 'canli');
  if (d.status !== 'ok') { if (d.status === 'error') FS.msg(box, 'fs-err', 'Canlı maçlar yüklenemedi.'); return; }
  const live = d.data.filter((r) => r.grp === 'canli'), soon = d.data.filter((r) => r.grp === 'yakin');
  if (!live.length) FS.msg(box, 'fs-note', 'Şu an takip edilen liglerde oynanan maç yok.' + (soon.length ? ' Birazdan başlayacak maçlar aşağıda.' : ''));
  const grid = FS.el('div', 'fs-livegrid');
  live.forEach((r) => {
    const c = FS.el('article', 'fs-lc');
    const head = FS.el('button', 'head');
    head.type = 'button';
    head.title = 'Maç penceresini aç';
    head.onclick = () => FS.detay(r);
    const top = FS.el('div', 'top');
    top.append(FS.el('span', 'lg', `${r.flag} ${r.short}`), FS.el('span', 'st live', '● ' + (r.clock || 'Canlı')));
    const sb = FS.el('div', 'sb');
    const tm = (n, rk) => { const t = FS.el('div', 'tm'); t.append(FS.badgeEl(n), FS.el('b', '', n), FS.el('span', 'rk', rk ? rk + '.' : '')); return t; };
    sb.append(tm(r.home, r.hRank), FS.el('div', 'sc', `${r.hg ?? 0} - ${r.ag ?? 0}`), tm(r.away, r.aRank));
    head.append(top, sb);
    const body = FS.el('div', 'body');
    const lb = FS.liveBox(r);
    const side = FS.el('details', 'side more');
    side.append(FS.el('summary', '', '💡 Maç nasıl gidiyor? Canlı yorum ve tahminler'), FS.canliBox(r));
    const left = FS.el('div', 'left');
    const ms = FS.sahaBox(r, { pitch: 1, mini: 1 });
    if (ms) { ms.title = 'Şutların sahadaki yeri · ayrıntı için maç penceresini aç'; ms.onclick = () => FS.detay(r); left.append(ms); }
    if (lb) left.append(FS.liveBox({ ...r, ...FS.woodOf(r) }));
    body.append(left, side);
    c.append(head, body);
    grid.append(c);
  });
  if (live.length) box.append(grid);
  if (soon.length) {
    const s = FS.el('div', 'fs-soon');
    s.append(FS.el('h3', '', '⏰ Birazdan başlayacak'));
    soon.forEach((r) => {
      const b = FS.el('button', 'row');
      b.type = 'button';
      b.title = 'Maç penceresini aç';
      b.append(FS.el('span', 'tm', r.time), FS.el('span', 'lg', `${r.flag} ${r.short}`), FS.el('span', 'k', r.key), FS.el('span', 'p', r.pH != null ? `1 %${r.pH} · X %${r.pD} · 2 %${r.pA}` : 'oran yok'));
      b.onclick = () => FS.detay(r);
      s.append(b);
    });
    box.append(s);
  }
});

// Maç penceresi: tıklanan maçın istatistikleri, olayları ve maç öncesi tahmini
FS.detay = (r) => { FS.detayOpen = true; dash.setParams({ detay: r.league + '|' + r.key }); };
// Paylaşılan bağlantı (?mac=lig|ev - dep) sayfa açılınca maç penceresini açar
try { if (new URLSearchParams(location.search).get('mac')) FS.detayOpen = true; } catch { /* yok */ }
FS.macLink = (r) => { const u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('mac', r.league + '|' + r.key); return u.toString(); };
FS.paylas = async (r, b) => {
  const url = FS.macLink(r), sk = r.hg != null && r.hg !== '' && r.state !== 'pre' ? ` ${r.hg}-${r.ag} ` : ' - ';
  const text = `${r.home}${sk}${r.away} · Çok Ekstra Futbol`;
  try { if (navigator.share) { await navigator.share({ title: text, text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); b.textContent = '✓ Bağlantı kopyalandı'; } catch { prompt('Bağlantıyı kopyala:', url); }
  setTimeout(() => { b.textContent = '🔗 Paylaş'; }, 2500);
};
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && FS.detayOpen && FS.detayClose) FS.detayClose(); });
dash.draw('mac-detay', (box) => {
  const close = () => { FS.detayOpen = false; box.hidden = true; box.replaceChildren(); dash.setParams({ detay: '' }); try { if (location.search.includes('mac=')) history.replaceState(null, '', location.pathname); } catch { /* yok */ } };
  FS.detayClose = close;
  if (!FS.detayOpen || !dash.params().detay) { box.hidden = true; box.replaceChildren(); return; }
  const d = dash.data('detay'), r = d.status === 'ok' ? d.data[0] : null;
  box.hidden = false;
  box.onclick = (e) => { if (e.target === box) close(); };
  const p = FS.el('div', 'pn');
  p.setAttribute('role', 'dialog');
  p.setAttribute('aria-modal', 'true');
  const btn = (cls, t, fn) => { const b = FS.el('button', cls, t); b.type = 'button'; b.onclick = fn; return b; };
  const keep = box.querySelector('.pn') ? box.querySelector('.pn').scrollTop : 0;
  box.replaceChildren(p);
  if (!r) {
    p.append(FS.el('p', 'fs-note', d.status === 'ok' ? 'Bu maç artık listede yok.' : d.status === 'error' ? 'Maç bilgisi yüklenemedi.' : 'Yükleniyor…'), btn('fs-btn', 'Kapat', close));
    return;
  }
  p.setAttribute('aria-label', r.key);
  const D = FS.dec, pc = (v) => (v == null || v === '' ? '—' : '%' + v);
  const top = FS.el('div', 'top');
  top.append(FS.el('span', 'lg', `${r.flag} ${r.short}`), FS.el('span', 'dt', FS.dayLbl(r.day) + ' · ' + r.time));
  FS.status(top, r, Date.now());
  top.append(btn('x', '✕', close));
  const sb = FS.el('div', 'sb');
  const team = (n, rank, form) => {
    const t = FS.el('div', 'tm');
    t.append(FS.badgeEl(n), FS.el('b', '', n), FS.el('span', 'rk', rank ? rank + '. sırada' : ''));
    if (form) t.append(FS.chips(form, true));
    return t;
  };
  sb.append(team(r.home, r.hRank, r.hForm), FS.el('div', 'sc' + (r.hg == null ? ' pre' : ''), r.hg != null ? `${r.hg} - ${r.ag}` : r.time), team(r.away, r.aRank, r.aForm));
  p.append(top, sb);
  {
    const eid0 = FS.eidOf(r);
    if (eid0 && FS.SLUG[r.league]) FS.akisFetch(r, eid0);
    const A0 = eid0 ? FS.akis[eid0] : null, ven = A0 && A0.venue, rf = r.ref || (A0 && A0.ref) || '';
    const inf = FS.el('div', 'fs-yer');
    inf.append(FS.el('span', '', '🏟️ ' + (ven || (A0 && A0.busy ? 'Stadyum yükleniyor…' : 'Stadyum bilinmiyor')) + (A0 && A0.att ? ` · ${A0.att.toLocaleString('tr-TR')} seyirci` : '')));
    const rs = FS.el('span', '', '🧑‍⚖️ Hakem: ' + (rf || 'henüz açıklanmadı'));
    if (rf) { const RM = (FS.refMap((dash.data('matches').data) || [])[rf]); if (RM && RM.n >= 3) rs.append(FS.el('small', '', ` · bu sezon ${RM.n} maç, maç başı ${(RM.k / RM.n).toFixed(1)} kart`)); }
    inf.append(rs);
    p.append(inf);
  }
  const live = r.state === 'in' || r.state === 'post', mk = r.league + '|' + r.key;
  const TABS = live ? [['ozet', 'Özet'], ['ist', 'İstatistik'], ['kadro', 'Kadrolar'], ['tahmin', 'Tahmin']] : [['tahmin', 'Tahmin'], ['kadro', 'Kadrolar']];
  if (FS.detayKey !== mk) { FS.detayKey = mk; FS.detayTab = TABS[0][0]; FS.oyuncu = null; }
  const tab = TABS.some((t) => t[0] === FS.detayTab) ? FS.detayTab : TABS[0][0];
  const tb = FS.el('div', 'tabs');
  tb.setAttribute('role', 'tablist');
  TABS.forEach(([k, l]) => { const b = btn('tb' + (k === tab ? ' on' : ''), l, () => { FS.detayTab = k; FS.detayScroll0 = true; dash.draw('mac-detay'); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(k === tab)); tb.append(b); });
  p.append(tb);
  const body = FS.el('div', 'tbody');
  p.append(body);
  const W = FS.woodOf(r), R2 = { ...r, ...W };
  if (tab === 'ozet') {
    const sh = FS.sahaBox(r, { pitch: 1, rec: 1 });
    body.append(FS.ozetStats(R2));
    if (sh) body.append(sh);
    else { const lb = FS.liveBox(R2); if (lb) body.append(lb); }
  } else if (tab === 'ist') {
    const lb = FS.liveBox(R2);
    if (lb) body.append(lb);
    const fl = FS.sahaBox(r, { mom: 1, tl: 1 });
    if (fl) body.append(fl);
    if (!lb && !fl) body.append(FS.el('p', 'fs-note', 'Bu maç için istatistik yok.'));
  } else if (tab === 'kadro') {
    body.append(FS.kadroBox(r));
  } else {
    if (!live) body.append(FS.el('p', 'fs-note', 'Maç henüz başlamadı. Başlayınca canlı saha, istatistik ve oyuncu puanları burada görünür.'));
    if (r.state === 'in') body.append(FS.canliBox(r));
    if (r.state === 'post') { const v = FS.verdictEl(r, 'res'); if (v) body.append(v); }
    const pre = FS.el('div', 'pre');
    pre.append(FS.el('div', 'hd', '🔮 Maç öncesi tahmin'));
    const EK = FS.eksik(r), RA = EK && EK.adj ? { ...r, xgH: EK.adj.xgH, xgA: EK.adj.xgA, xgT: EK.adj.xgT } : r;
    pre.append(FS.tahminBox(r));
    const rl = FS.refLine(r), kb = FS.kuponBox(r, FS.oranlar(RA)), hh = FS.h2hBox(r);
    if (hh) pre.append(hh);
    if (rl) pre.append(rl);
    if (kb) pre.append(kb);
    const more = FS.el('details', 'more');
    more.append(FS.el('summary', '', 'Daha fazla: eksik oyuncular ve tüm oranlar'), FS.eksikBox(r, EK), FS.oranTablo(RA));
    if (r.tags) { const tg = FS.el('div', 'tags'); r.tags.split('|').forEach((t) => tg.append(FS.el('span', 'tag', t))); more.append(tg); }
    more.open = !!FS.detayMore;
    more.ontoggle = () => { FS.detayMore = more.open; };
    pre.append(more);
    body.append(pre);
  }
  const act = FS.el('div', 'act');
  const shb = btn('fs-btn', '🔗 Paylaş', () => FS.paylas(r, shb));
  shb.title = 'Bu maçın bağlantısını paylaş veya kopyala';
  act.append(shb);
  act.append(btn('fs-btn', '📊 Sezon karşılaştırması', () => { FS.detayOpen = false; dash.setParams({ league: r.league, team: r.home, mac: r.key, rakip: null, detay: '' }); FS.go('fikstur'); }), btn('fs-btn', 'Kapat', close));
  p.append(act);
  p.scrollTop = FS.detayScroll0 ? 0 : keep;
  FS.detayScroll0 = false;
});

// Menü: sayfa bölümlere ayrılır, aynı anda bir bölüm görünür
FS.VIEWS = ['bugun', 'canli', 'favori', 'takim', 'kars', 'fikstur', 'liderler', 'karne', 'tablo', 'ligler', 'basket', 'oyuncu'];
FS.go = (v, scroll) => {
  if (!FS.VIEWS.includes(v)) v = 'bugun';
  FS.view = v;
  document.querySelectorAll('.fs').forEach((r) => r.classList.add('tabs'));
  document.querySelectorAll('[data-v]').forEach((el) => el.classList.toggle('on', el.dataset.v.split(' ').includes(v)));
  document.querySelectorAll('.fs-nav [data-view], .fs-sub [data-view]').forEach((b) => b.setAttribute('aria-current', (b.dataset.grp ? b.dataset.grp.split(' ').includes(v) : b.dataset.view === v) ? 'page' : 'false'));
  try { if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v); } catch {}
  ['mac-grafik', 'kars-grafik', 'gidisat-grafik', 'ikili-grafik', 'fx-grafik', 'ligler-grafik', 'yan-ligler'].forEach((n) => dash.draw(n));
  if (scroll !== false) document.querySelectorAll('.fs').forEach((n) => { const t = n.getBoundingClientRect().top + window.scrollY; if (window.scrollY > t) window.scrollTo({ top: t, behavior: 'smooth' }); });
};
document.querySelectorAll('.fs-nav [data-view], .fs-sub [data-view]').forEach((b) => b.addEventListener('click', () => FS.go(b.dataset.view)));
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (FS.VIEWS.includes(v) && v !== FS.view) FS.go(v, false); });
FS.go(location.hash.slice(1), false);

// Basketbol bölümü
FS.BGUN = [[-1, 'Dün'], [0, 'Bugün'], [1, 'Yarın'], [2, '2 gün sonra']];
dash.draw('basket-gun', (box) => {
  const cur = +dash.params().bgun || 0;
  box.replaceChildren(...FS.BGUN.map(([v, t]) => {
    const b = FS.el('button', '');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(v === cur));
    b.append(FS.el('span', 'g', t), FS.el('span', 'd', FS.dayLbl(FS.dayOf(v), { month: 'short', weekday: 'short' })));
    b.onclick = () => dash.setParams({ bgun: String(v) });
    return b;
  }));
});
FS.bkLogo = (url, name) => {
  const b = FS.el('span', 'fs-badge sm');
  if (url) { b.classList.add('logo'); b.style.background = '#fff'; const i = new Image(); i.alt = ''; i.referrerPolicy = 'no-referrer'; i.loading = 'lazy'; i.decoding = 'async'; i.src = /^https:\/\/a\.espncdn\.com\/i\//.test(url) ? 'https://a.espncdn.com/combiner/i?img=' + url.slice(21) + '&w=80&h=80' : url; i.onerror = () => { i.remove(); FS.badge(b, name); }; b.append(i); } else FS.badge(b, name);
  return b;
};
dash.draw('basket-ozet', (box) => {
  const d = dash.data('basket');
  box.replaceChildren();
  if (d.status !== 'ok') return;
  const rows = d.data, live = rows.filter((r) => r.state === 'in').length, done = rows.filter((r) => r.state === 'post'), hit = done.filter((r) => r.vd[0] && r.vd[0][0]).length;
  const tile = (ico, k, v, s) => { const t = FS.el('div', 'fs-pill'); t.append(FS.el('span', 'i', ico), FS.el('span', 'k', k), FS.el('b', 'v', v), FS.el('span', 's', s)); return t; };
  box.append(tile('🏀', 'Maç sayısı', String(rows.length), 'NBA'), tile('🔴', 'Canlı', String(live), live ? 'şu an oynanıyor' : 'oynanan maç yok'),
    tile('✅', 'Biten maçta favori', done.length ? `${hit} / ${done.length}` : '—', done.length ? 'favori kazandı' : 'henüz biten yok'));
});
dash.draw('basket-liste', (box) => {
  const d = dash.data('basket');
  box.replaceChildren();
  if (d.status !== 'ok') { if (d.status === 'error') FS.msg(box, 'fs-err', 'Basketbol maçları yüklenemedi.'); return; }
  if (!d.data.length) { FS.msg(box, 'fs-note', 'Bu gün NBA maçı yok.'); return; }
  const o2 = (v) => (v ? (+v).toFixed(2).replace('.', ',') : '—'), d1 = (v) => String(v).replace('.', ',');
  box.append(...d.data.map((r) => {
    const c = FS.el('article', 'fs-bk' + (r.state === 'in' ? ' live' : ''));
    const top = FS.el('div', 'top');
    top.append(FS.el('span', 'lg', '🏀 NBA'), FS.el('span', 'st' + (r.state === 'in' ? ' live' : ''), r.state === 'in' ? '● ' + r.clock : r.state === 'post' ? 'Bitti' : r.state === 'ert' ? 'Ertelendi' : FS.dayLbl(r.day) + ' · ' + r.time));
    c.append(top);
    const qs = [String(r.hq || '').split('-').filter(Boolean), String(r.aq || '').split('-').filter(Boolean)];
    const sb = FS.el('div', 'sb');
    [['a', r.away, r.aab, r.alogo, r.arec, r.as, r.hs, qs[1], 'Deplasman'], ['h', r.home, r.hab, r.hlogo, r.hrec, r.hs, r.as, qs[0], 'Ev sahibi']].forEach(([k, n, ab, logo, rec, sc, osc, q, lbl]) => {
      const row = FS.el('div', 'tm' + (r.fav === k ? ' fav' : ''));
      const nm = FS.el('div', 'nm');
      nm.append(FS.el('b', '', n), FS.el('span', 'rec', `${rec || ''} · ${lbl}` + (r.fav === k ? ' · favori' : '')));
      row.append(FS.bkLogo(logo, n), nm);
      const qq = FS.el('span', 'q');
      q.forEach((x) => qq.append(FS.el('i', '', x)));
      row.append(qq, FS.el('span', 'sc' + (sc == null ? ' pre' : r.state === 'post' && sc < osc ? ' lose' : ''), sc == null ? '' : String(sc)));
      sb.append(row);
    });
    c.append(sb);
    // Sade tahmin: kim kazanır, kaç farkla, toplam kaç sayı
    const th = FS.el('div', 'fs-tah');
    if (r.pH != null) {
      const kz = FS.el('div', 'kz'), bar = FS.el('div', 'bar');
      kz.append(FS.el('div', 'q', '🏆 Kim kazanır?'));
      [[r.away + ' kazanır', r.pA, 'a'], [r.home + ' kazanır', r.pH, 'h']].forEach(([l, v, k]) => { const sg = FS.el('div', 'sg ' + k); sg.style.flexGrow = String(Math.max(v, 14)); sg.append(FS.el('b', '', '%' + v), FS.el('span', '', l)); bar.append(sg); });
      const mx = Math.max(r.pH, r.pA), who = r.pH >= r.pA ? r.home : r.away;
      kz.append(bar, FS.el('p', 'an', mx >= 70 ? `${who} açık favori.` : mx >= 57 ? `${who} biraz önde.` : 'Çok dengeli bir maç.'));
      th.append(kz);
    }
    const ql = FS.qList();
    if (r.sp != null) ql.q('📏', 'Kaç sayı farkla?', `${r.sp <= 0 ? r.home : r.away} yaklaşık ${d1(Math.abs(r.sp))} sayı farkla kazanır`, 'Bahis piyasasının beklediği fark (handikap)');
    if (r.line != null) ql.q('🔢', 'Toplam kaç sayı olur?', `Yaklaşık ${d1(r.line)} sayı`, r.exp != null ? `İki takımın sezon ortalamasına göre ${d1(Math.round(r.exp * 10) / 10)}; ${r.exp > r.line + 3 ? 'bol sayılı geçebilir' : r.exp < r.line - 3 ? 'az sayılı geçebilir' : 'beklentiyle uyumlu'}.` : '');
    if (ql.childNodes.length) th.append(ql);
    if (th.childNodes.length) c.append(th);
    const more = FS.el('details', 'fs-bkmore');
    more.append(FS.el('summary', '', 'Ayrıntılar: sakatlar, fikirler, istatistik'));
    const cA = c.append.bind(c);
    if (r.vd.length) {
      const v = FS.el('div', 'fs-vd');
      v.append(FS.el('span', 'sum', `Tahminlerimiz: ${r.vd.length} tahminin ${r.vd.filter(([ok]) => ok).length} tanesi tuttu`));
      r.vd.forEach(([ok, t]) => v.append(FS.el('span', 'tag ' + (ok ? 'ok' : 'no'), (ok ? '✓ ' : '✗ ') + t + (ok ? ' · tuttu' : ' · tutmadı'))));
      c.append(v);
    }
    if (r.inj && (r.inj.h.length || r.inj.a.length)) {
      const ek = FS.el('div', 'fs-bkinj');
      ek.append(FS.el('div', 'hd', '🩹 Sakat / eksik oyuncular'));
      [[r.aab || r.away, r.inj.a], [r.hab || r.home, r.inj.h]].forEach(([t, L]) => {
        const p = FS.el('p', '');
        p.append(FS.el('b', '', t + ': '), document.createTextNode(L.length ? L.map((x) => `${x.name}${x.star ? ' ⭐' : ''} (${x.status}${x.what ? ', ' + x.what : ''}${x.ret ? ', dönüş ' + x.ret : ''})`).join(' · ') : 'eksik yok'));
        ek.append(p);
      });
      more.append(ek);
    }
    const pre = FS.el('div', 'fs-fk pre');
    pre.append(FS.el('div', 'hd', '🔮 Maç öncesi fikirler'));
    const ul = FS.el('ul', '');
    r.pre.forEach(([t, ok]) => { const li = FS.el('li', ok == null ? '' : ok ? 'ok' : 'no'); li.append(document.createTextNode(t)); if (ok != null) li.append(FS.el('span', 'st', ok ? (r.state === 'post' ? ' · tuttu' : ' · şu an tutuyor') : r.state === 'post' ? ' · tutmadı' : ' · şu an tutmuyor')); ul.append(li); });
    pre.append(ul);
    more.append(pre);
    if (r.now.length) {
      const nw = FS.el('div', 'fs-fk');
      nw.append(FS.el('div', 'hd', '💡 Şu anki fikirler'));
      const u2 = FS.el('ul', '');
      r.now.forEach((t) => u2.append(FS.el('li', '', t)));
      nw.append(u2);
      more.append(nw);
    }
    if (r.state !== 'pre' && (+r.hfg || +r.afg)) {
      const st = FS.el('div', 'fs-tvc sm');
      st.style.setProperty('--ca', 'var(--pitch2)');
      st.style.setProperty('--cb', 'var(--blue)');
      const g = FS.el('div', 'grp');
      g.append(FS.el('div', 'gh', `📊 Maç istatistiği · ${r.aab} – ${r.hab}`));
      [['Saha içi %', r.afg, r.hfg], ['Üçlük %', r.a3p, r.h3p], ['Ribaund', r.areb, r.hreb], ['Asist', r.aast, r.hast]].forEach(([k, a, h]) => {
        a = +a || 0; h = +h || 0;
        const row = FS.el('div', 'r');
        row.append(FS.el('b', 'va' + (a > h ? ' on' : ''), d1(a)), FS.el('span', 'k', k), FS.el('b', 'vb' + (h > a ? ' on' : ''), d1(h)));
        const bar = FS.el('div', 'bar'), mx = Math.max(a, h, 1e-9);
        [['a', a, h > a], ['b', h, a > h]].forEach(([cl, v, dim]) => { const s = FS.el('span', 'h ' + cl), i = FS.el('i', dim ? 'dim' : ''); i.style.width = (100 * v) / mx + '%'; s.append(i); bar.append(s); });
        row.append(bar);
        g.append(row);
      });
      st.append(g);
      more.append(st);
    }
    if (r.aldr || r.hldr) {
      const l = FS.el('div', 'ldr');
      l.append(FS.el('div', 'hd', r.state === 'pre' ? '⭐ Sezon liderleri' : '⭐ Maçın liderleri'));
      if (r.aldr) l.append(FS.el('p', '', `${r.aab}: ${r.aldr}`));
      if (r.hldr) l.append(FS.el('p', '', `${r.hab}: ${r.hldr}`));
      more.append(l);
    }
    if (more.childNodes.length > 1) cA(more);
    return c;
  }));
});

// Eksik oyuncular: kartta kısa şerit, maç penceresinde liste ve etkisi
FS.ekChip = (r) => {
  const E = FS.eksik(r);
  if (!E) return null;
  const n = (E.h ? E.h.list.filter((p) => p.w >= 0.5).length : 0) + (E.a ? E.a.list.filter((p) => p.w >= 0.5).length : 0);
  if (!n) return null;
  const top = [...(E.h ? E.h.list : []), ...(E.a ? E.a.list : [])].filter((p) => p.w >= 0.5 && p.starts > 0).slice(0, 2).map((p) => p.name.split(' ').slice(-1)[0]);
  const c = FS.el('div', 'fs-ekc');
  c.append(FS.el('span', '', `🩹 ${n} eksik` + (top.length ? `: ${top.join(', ')}` : '')));
  if (E.adj && E.adj.changed) c.append(FS.el('b', '', `gol beklentisi ${FS.dec(r.xgH)}–${FS.dec(r.xgA)} → ${FS.dec(E.adj.xgH)}–${FS.dec(E.adj.xgA)}`));
  return c;
};
FS.eksikBox = (r, E) => {
  const w = FS.el('div', 'fs-ek');
  w.append(FS.el('div', 'hd', '🩹 Eksik oyuncular ve etkisi'));
  if (!E) { w.append(FS.el('p', 'note', 'Bu maç için eksik oyuncu bilgisi yok.')); return w; }
  const cols = FS.el('div', 'cols');
  [['h', r.home], ['a', r.away]].forEach(([k, name]) => {
    const S = E[k], col = FS.el('div', 'col');
    col.append(FS.el('b', 'tm', name));
    if (!S) { col.append(FS.el('p', 'note', 'Bilgi yok.')); cols.append(col); return; }
    col.append(FS.el('span', 'st' + (S.lineup ? ' on' : ''), S.lineup ? `✅ İlk 11 açıklandı${S.form ? ' · ' + S.form : ''}` : '⏳ İlk 11 henüz açıklanmadı'));
    const ul = FS.el('ul', '');
    S.list.forEach((p) => {
      const li = FS.el('li', p.w >= 0.75 ? 'out' : 'dbt');
      li.append(FS.el('b', '', p.name), FS.el('span', 'pos', { G: 'kaleci', D: 'defans', M: 'orta saha', F: 'forvet' }[p.pos] || ''), FS.el('span', 'rs', p.reason));
      const info = [p.detail, p.starts ? `sezonda ${p.starts} maç ilk 11` : '', p.g ? `${p.g} gol` : '', p.a ? `${p.a} asist` : ''].filter(Boolean).join(' · ');
      if (info) li.append(FS.el('small', '', info));
      ul.append(li);
    });
    if (S.list.length) col.append(ul);
    else col.append(FS.el('p', 'note', S.fpl || S.lineup ? 'Bilinen eksik yok.' : 'Bu lig için sakatlık listesi yok; ilk 11 açıklanınca (maçtan ~1 saat önce) kadroda olmayan düzenli oyuncular burada görünür.'));
    if (S.risk.length) col.append(FS.el('p', 'risk', '⚠️ Ceza sınırında (1 sarı kart daha görürse sonraki maçta yok): ' + S.risk.map(([n, y]) => `${n} (${y} sarı)`).join(', ')));
    if (S.list.length) {
      const imp = [];
      if (S.att < 0.995) imp.push(`hücum gücü %${Math.round((1 - S.att) * 100)} düşük (eksiklerin sezondaki gol + asist payı %${Math.round(S.loss * 100)})`);
      if (S.defx > 1.005) imp.push(`rakibin gol beklentisi %${Math.round((S.defx - 1) * 100)} artar (eksik kaleci / defans)`);
      if (imp.length) col.append(FS.el('p', 'imp', '📉 ' + imp.join('; ') + '.'));
    }
    cols.append(col);
  });
  w.append(cols);
  if (E.adj) {
    const A = E.adj, t = FS.el('div', 'adj');
    const cell = (k, a, b) => { const c = FS.el('div', 'c'); c.append(FS.el('span', 'k', k), FS.el('b', '', b), FS.el('small', '', a === b ? 'değişmedi' : `önce ${a}`)); return c; };
    t.append(FS.el('div', 'gh', '🔄 Eksiklere göre yeniden hesap'),
      cell('⚽ Gol beklentisi', `${FS.dec(r.xgH)} – ${FS.dec(r.xgA)}`, `${FS.dec(A.xgH)} – ${FS.dec(A.xgA)}`),
      cell('1 · X · 2', r.pH != null ? `%${r.pH} · %${r.pD} · %${r.pA}` : '—', `%${A.pH} · %${A.pD} · %${A.pA}`),
      cell('2,5 gol üst', r.pO25 != null ? `%${r.pO25}` : '—', A.pO25 != null ? `%${A.pO25}` : '—'));
    w.append(t);
    if (A.changed) {
      const d = A.pH - (r.pH ?? A.pH), side = d > 0 ? r.home : r.away;
      w.append(FS.el('p', 'idea', Math.abs(d) >= 3 ? `💡 Eksikler dengeyi ${side} lehine kaydırıyor: ${r.home} için kazanma şansı %${r.pH} → %${A.pH}.` : '💡 Eksikler maçın dengesini pek değiştirmiyor.'));
    }
  }
  w.append(FS.el('p', 'dis', 'Kaynak: Premier League için Fantasy Premier League (resmi sakat / cezalı listesi), diğer liglerde ve kupalarda açıklanan ilk 11 (ESPN). Bahis oranları sakatlıkları zaten kısmen içerir; yeniden hesap istatistik tahminidir. Kupa maçlarında sarı kart riski gösterilmez.'));
  return w;
};
dash.draw('ek-yukle', (el) => { el.hidden = true; });

// Güncel futbol haberleri: kayan şerit (fare üstündeyken durur)
FS.ago = (ts) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(ts)) / 60000));
  return m < 1 ? 'şimdi' : m < 60 ? m + ' dk önce' : Math.floor(m / 60) < 24 ? Math.floor(m / 60) + ' sa önce' : Math.floor(m / 1440) + ' gün önce';
};
dash.draw('haber-serit', (box) => {
  const d = dash.data('haberler');
  box.replaceChildren();
  const rows = d.status === 'ok' ? d.data.filter((r) => r.title && /^https:\/\//.test(r.link)) : [];
  box.hidden = !rows.length;
  if (!rows.length) return;
  const lab = FS.el('span', 'lab', '📰 Güncel');
  const vp = FS.el('div', 'vp'), track = FS.el('div', 'track');
  const one = (aria) => {
    const g = FS.el('div', 'grp');
    if (!aria) g.setAttribute('aria-hidden', 'true');
    rows.forEach((r) => {
      const a = FS.el('a', 'it');
      a.href = r.link; a.target = '_blank'; a.rel = 'noopener noreferrer';
      if (!aria) a.tabIndex = -1;
      a.append(FS.el('b', '', r.title), FS.el('small', '', `${r.src} · ${FS.ago(r.ts)}`));
      g.append(a);
    });
    return g;
  };
  track.append(one(true), one(false));
  vp.append(track);
  box.append(lab, vp);
  requestAnimationFrame(() => { const w = track.firstChild.getBoundingClientRect().width; if (w) track.style.animationDuration = Math.round(w / 55) + 's'; });
});
setInterval(() => { if (FS.view === 'bugun' && !document.hidden) dash.draw('haber-serit'); }, 10 * 60 * 1000);

// Tahmin karnesi
dash.draw('karne-view', (box) => {
  const d = dash.data('karne');
  box.replaceChildren();
  FS.state(box, 'karne');
  if (d.status !== 'ok') { if (d.status === 'error') FS.msg(box, 'fs-err', 'Tahmin karnesi yüklenemedi.'); return; }
  const R = d.data, lg = FS.league(), me = R.find((r) => r.grp === 'lig' && r.key === lg), all = R.find((r) => r.grp === 'tum');
  const pct = (v) => (v == null ? '—' : '%' + v);
  const pills = FS.el('div', 'fs-kpills');
  const pill = (k, v, s) => { const c = FS.el('div', 'p'); c.append(FS.el('span', 'k', k), FS.el('b', '', v), FS.el('span', 's', s)); return c; };
  // Sade özet: soru-cevap
  const TH = R.filter((r) => r.grp === 'thafta'), LG = R.filter((r) => r.grp === 'lig' && r.favN >= 20), BD = R.filter((r) => r.grp === 'band');
  if (all && all.favN) {
    const w = FS.el('div', 'fs-tah'), ls = FS.qList();
    w.append(FS.el('div', 'q', '🎯 Tahminlerimiz ne kadar tutuyor?'));
    const t0 = TH[0], t1 = TH[1];
    if (t0 && t0.favN) ls.q('📅', 'Son hafta tuttu mu?', `${t0.favN} maçın ${t0.favW} tanesinde favori kazandı (%${t0.fav})`, `${t0.label}${t0.ouN ? ` · 2.5 gol tahmini %${t0.ou} tuttu` : ''}${t0.favN < 15 ? ' · hafta yeni başladı, maç sayısı az' : ''}`);
    if (t1 && t1.favN && t0 && t0.favN) ls.q('↔️', 'Geçen haftaya göre?', t0.fav > t1.fav + 3 ? 'Daha iyi gidiyor' : t0.fav < t1.fav - 3 ? 'Biraz daha kötü' : 'Hemen hemen aynı', `Geçen hafta (${t1.label}) favori %${t1.fav} kazanmıştı.`);
    ls.q('📊', 'Bütün sezonda?', `${all.favN} maçta favori kazanma oranı %${all.fav}`, `Yani her 10 maçın yaklaşık ${Math.round(all.fav / 10)} tanesinde. Kalanında beraberlik ya da sürpriz oldu.${all.ouN ? ` 2.5 gol tahmini %${all.ou} tuttu.` : ''}`);
    if (LG.length >= 2) { const s = [...LG].sort((a, b) => b.fav - a.fav), hi = s[0], lo = s[s.length - 1]; ls.q('🏅', 'Hangi ligde daha çok tutuyor?', `En çok ${hi.label} (%${hi.fav}) · en az ${lo.label} (%${lo.fav})`, 'En az tutan ligde sürpriz daha sık oluyor.'); }
    const b70 = BD.find((r) => r.key === '70+'), b50 = BD.find((r) => r.key === '<50');
    if (b70) ls.q('🔒', 'Favori çok netse ne oluyor?', `%70 üstü favoriler %${b70.fav} kazandı`, b50 ? `Favorinin şansı %50'nin altındaysa bu oran yalnızca %${b50.fav}: o maçlar gerçekten belirsiz.` : '');
    w.append(ls); box.append(w);
  }
  const src = me || all;
  if (src) pills.append(
    pill('🏆 Favori kazandı', pct(src.fav), src.favN ? `${src.favN} maçta` : 'oran yok'),
    pill('⚽ 2.5 gol tahmini', pct(src.ou), src.ouN ? `${src.ouN} maçta` : 'oran yok'),
    pill('🤝 KG tahmini', pct(src.kg), src.kgN ? `${src.kgN} maçta` : '—'),
  );
  box.append(FS.el('h3', 'fs-kh', (me ? lg : 'Tüm ligler') + ' · bu sezon'), pills);
  const bar = (v) => { const c = FS.el('td', 'b'); if (v == null) { c.textContent = '—'; return c; } const w = FS.el('span', 'bar'); const i = FS.el('i'); i.style.width = v + '%'; i.className = v >= 60 ? 'hi' : v >= 50 ? 'mid' : 'lo'; w.append(i); c.append(w, FS.el('b', '', '%' + v)); return c; };
  const table = (title, rows, cols) => {
    const w = FS.el('div', 'fs-ktab');
    w.append(FS.el('h4', '', title));
    const t = FS.el('table', 'fs-table'), hd = FS.el('tr');
    ['', 'Maç', ...cols.map((c) => c[1])].forEach((h) => hd.append(FS.el('th', '', h)));
    const th = FS.el('thead'); th.append(hd); t.append(th);
    const tb = FS.el('tbody');
    rows.forEach((r) => {
      const tr = FS.el('tr', r.sel ? 'sel' : '');
      tr.append(FS.el('td', 'nm', r.label), FS.el('td', 'n', String(r.n)), ...cols.map((c) => bar(r[c[0]])));
      if (r.grp === 'lig') { tr.style.cursor = 'pointer'; tr.onclick = () => dash.setParams({ league: r.key, team: null, mac: null, rakip: null }); }
      tb.append(tr);
    });
    t.append(tb); w.append(t);
    return w;
  };
  const C3 = [['fav', 'Favori'], ['ou', '2.5 gol'], ['kg', 'KG']];
  const wk = R.filter((r) => r.grp === 'hafta');
  if (wk.length) box.append(table('📅 ' + lg + ' · son haftalar', wk, C3));
  box.append(table('🌍 Lig lig', [...R.filter((r) => r.grp === 'lig'), ...(all ? [all] : [])], C3));
  const bd = R.filter((r) => r.grp === 'band');
  if (bd.length) box.append(table('🎚️ Favori ne kadar netse', bd, [['fav', 'Favori kazandı']]));
});

// Gol ve asist krallığı
dash.draw('golcu-kartlar', (box) => {
  const d = dash.data('golcu'), lg = FS.league();
  box.replaceChildren();
  if (d.status !== 'ok') return;
  const L = d.data.filter((x) => x.league === lg);
  box.closest('section').hidden = !L.length;
  if (!L.length) return;
  const st = dash.data('standings'), teams = new Set(st.status === 'ok' ? st.data.map((r) => r.team) : []);
  [['g', '⚽ Gol krallığı', 'gol'], ['a', '🅰️ Asist krallığı', 'asist']].forEach(([k, title, unit]) => {
    const list = L.filter((x) => x.kind === k).sort((a, b) => +a.rank - +b.rank).slice(0, 10);
    if (!list.length) return;
    const c = FS.el('div', 'fs-lcard');
    const h = FS.el('h3', '', title); h.append(FS.el('small', '', unit));
    c.append(h);
    let prev = null, pos = 0;
    list.forEach((r, i) => {
      if (+r.value !== prev) { pos = i + 1; prev = +r.value; }
      const row = FS.el('div', 'fs-lrow');
      const nm = FS.el('span', 'pl', r.player); nm.append(FS.el('small', '', ' · ' + r.team + (r.matches ? ` · ${r.matches} maç` : '')));
      row.append(FS.el('span', 'pos', pos), FS.badgeEl(r.team), nm, FS.el('span', 'val', r.value));
      if (teams.has(r.team)) row.onclick = () => { dash.setParams({ team: r.team, mac: null }); FS.go('takim'); };
      else row.style.cursor = 'default';
      c.append(row);
    });
    box.append(c);
  });
});

// Aralarındaki son maçlar
FS.h2hBox = (r) => {
  const L = FS.h2hOf(r);
  if (!L.length) return null;
  const w = FS.el('div', 'fs-h2h');
  let a = 0, b = 0, x = 0;
  L.forEach((m) => { const hg = +m.hg, ag = +m.ag; if (hg === ag) x++; else if ((hg > ag ? m.home : m.away) === r.home) a++; else if ((hg > ag ? m.home : m.away) === r.away) b++; });
  w.append(FS.el('div', 'hd', `🆚 Aralarındaki son ${L.length} maç`));
  w.append(FS.el('p', 'sum', `${r.home} ${a} galibiyet · ${x} beraberlik · ${r.away} ${b} galibiyet`));
  L.forEach((m) => {
    const rw = FS.el('div', 'm');
    const hg = +m.hg, ag = +m.ag, win = hg > ag ? m.home : hg < ag ? m.away : '';
    rw.append(FS.el('span', 'dt', FS.date(m.date, '%d.%m.%Y')), FS.el('span', 'h' + (win === m.home ? ' w' : ''), m.home), FS.el('b', 'sc', `${m.hg}-${m.ag}`), FS.el('span', 'a' + (win === m.away ? ' w' : ''), m.away));
    w.append(rw);
  });
  return w;
};

// Hakem satırı
FS.refLine = (r) => {
  if (!r.ref) return null;
  const p = FS.el('p', 'fs-ref');
  p.append(FS.el('b', '', '👨‍⚖️ Hakem: ' + r.ref));
  p.append(document.createTextNode(r.refK != null
    ? ` · bu sezon ${r.refN} maçta maç başı ${FS.dec(r.refK)} kart. Kart beklentisi hakemle birlikte hesaplandı: ${FS.dec(r.xkT0)} → ${FS.dec(r.xkT)}.`
    : ` · bu sezon ${r.refN || 'hiç'} maç yönetti; ortalaması için az, kart beklentisi yalnızca takımlardan.`));
  return p;
};

// Kupona ekle düğmeleri (maç başlamadıysa)
FS.kuponBox = (r, G) => {
  if (r.state === 'in' || r.state === 'post') return null;
  const opts = [];
  G.forEach((g) => g.rows.forEach((x) => {
    if (x.ad === '1 · X · 2') x.tri.forEach(([l, o, p]) => opts.push(['MS ' + l, o, p]));
    else if (/^Toplam gol 2,5/.test(x.ad)) opts.push(['2,5 Üst', x.oa, x.pa], ['2,5 Alt', x.ob, x.pb]);
    else if (/^KG/.test(x.ad)) opts.push(['KG Var', x.oa, x.pa], ['KG Yok', x.ob, x.pb]);
  }));
  const ok = opts.filter(([, o, p]) => +o > 1 && p != null);
  if (!ok.length) return null;
  const mac = r.league + '|' + r.key, cur = FS.kupon().find((x) => x.mac === mac);
  const w = FS.el('div', 'fs-kchips');
  w.append(FS.el('div', 'hd', '🎫 Kupona ekle'));
  const row = FS.el('div', 'ls');
  ok.forEach(([l, o, p]) => {
    const id = mac + '|' + l, b = FS.el('button', 'c' + (cur && cur.id === id ? ' on' : ''));
    b.type = 'button';
    b.setAttribute('aria-pressed', String(!!(cur && cur.id === id)));
    b.append(FS.el('i', '', l), FS.el('b', '', FS.o2(o)), FS.el('small', '', '%' + p));
    b.onclick = () => FS.kuponToggle({ id, mac, league: r.league, key: r.key, pick: l, odd: +(+o).toFixed(2), p: +p, ts: r.ts || null });
    row.append(b);
  });
  w.append(row, FS.el('p', 'dis', 'Bir maçtan tek seçim. Yalnızca hesaplama içindir; bahis yapılmaz.'));
  return w;
};

// Kupon paneli
dash.draw('kupon', (box) => {
  const L = FS.kupon();
  box.replaceChildren();
  box.hidden = !L.length;
  if (!L.length) { FS.kuponAcik = false; return; }
  const T = FS.kuponTop(L);
  const tg = FS.el('button', 'tg');
  tg.type = 'button';
  tg.setAttribute('aria-expanded', String(!!FS.kuponAcik));
  tg.append(FS.el('span', '', `🎫 Kupon ${L.length}`), FS.el('b', '', 'oran ' + FS.o2(T.odd)));
  tg.onclick = () => { FS.kuponAcik = !FS.kuponAcik; dash.draw('kupon'); };
  box.append(tg);
  if (!FS.kuponAcik) return;
  const pn = FS.el('div', 'pn');
  L.forEach((x) => {
    const it = FS.el('div', 'it');
    const t = FS.el('button', 'mc'); t.type = 'button';
    t.append(FS.el('span', '', x.key), FS.el('small', '', `${x.pick} · %${x.p}`));
    t.onclick = () => FS.detay({ league: x.league, key: x.key });
    const rm = FS.el('button', 'rm', '✕'); rm.type = 'button'; rm.setAttribute('aria-label', 'Kupondan çıkar');
    rm.onclick = () => FS.kuponSet(FS.kupon().filter((y) => y.id !== x.id));
    it.append(t, FS.el('b', 'o', FS.o2(x.odd)), rm);
    pn.append(it);
  });
  const sm = FS.el('div', 'sm');
  sm.append(FS.el('span', '', 'Toplam oran'), FS.el('b', '', FS.o2(T.odd)), FS.el('span', '', 'Tutma olasılığı'), FS.el('b', '', '%' + (Math.round(T.p * 1000) / 10).toString().replace('.', ',')));
  const clr = FS.el('button', 'fs-btn', 'Temizle'); clr.type = 'button'; clr.onclick = () => FS.kuponSet([]);
  pn.append(sm, FS.el('p', 'dis', 'Olasılıklar bahis payı çıkarılmış oranlardan ve sezon istatistiklerinden; maçlar birbirinden bağımsız sayılarak çarpılır. Yalnızca hesaplama içindir, bahis yapılmaz.'), clr);
  box.append(pn);
});

// Türk futbolu: seçili günün Süper Lig maçları ve Türk takımlarının Avrupa maçları; o gün yoksa sıradaki gün
dash.draw('turk-blok', (box) => {
  box.replaceChildren();
  const d = dash.data('bugun');
  if (d.status !== 'ok' || dash.params().maclig) { box.hidden = true; return; }
  const TR = 'Süper Lig (Türkiye)', isTR = (r) => r.league === TR || (r.cup && (r.hlg === TR || r.alg === TR));
  let rows = d.data.filter(isTR), head = '🇹🇷 Türk futbolu · ' + (FS.tum() ? 'önümüzdeki 3 gün' : FS.GUNLER[FS.gun()]);
  if (!rows.length) {
    const fx = dash.data('fixtures'), ma = dash.data('matches'), sk = dash.data('skorlar');
    if (fx.status === 'ok' && ma.status === 'ok' && sk.status === 'ok') {
      const all = FS.allFx(fx.data, sk.data), sm = FS.skorMap(sk.data);
      for (let k = FS.gun() + 1; k <= FS.gun() + 4 && !rows.length; k++) {
        const day = FS.dayOf(k), only = all.filter((f) => f.day === day && (f.league === TR || f.hlg === TR || f.alg === TR));
        if (only.length) { rows = FS.dayRows(only, ma.data, sm, day); head = '🇹🇷 Sıradaki Türk maçları · ' + FS.dayLbl(day); }
      }
    }
  }
  box.hidden = !rows.length;
  if (!rows.length) return;
  rows.sort((a, b) => a.ts - b.ts);
  box.append(FS.el('div', 'hd', head));
  const ls = FS.el('div', 'ls');
  rows.forEach((r) => {
    const b = FS.el('button', 'm' + (r.state === 'in' ? ' live' : ''));
    b.type = 'button';
    const dl = FS.gunAd(r.day), sc = r.hg != null ? `${r.hg} - ${r.ag}` : (FS.tum() && dl ? dl + ' ' : '') + r.time;
    b.append(FS.el('span', 'lg', r.cup ? `${r.flag} ${r.short}` : ''), FS.badgeEl(r.home, 'sm b1'), FS.el('span', 'h', r.home), FS.el('b', 'sc', r.state === 'in' ? `${sc} · ${r.clock}` : sc), FS.el('span', 'a', r.away), FS.badgeEl(r.away, 'sm b2'));
    if (r.pH != null && r.state !== 'post') b.append(FS.el('small', 'pr', `1 %${r.pH} · X %${r.pD} · 2 %${r.pA}` + FS.oranStr(r)));
    b.onclick = () => FS.detay(r);
    ls.append(b);
  });
  box.append(ls);
});

// Takımın kalan fikstürü: rakibin bugünkü sırasına ve iç saha / deplasmana göre zorluk rengi
dash.draw('takvim-liste', (box) => {
  box.replaceChildren();
  const d = dash.data('takvim'), st = dash.data('standings'), t = FS.first('team', 'team'), lg = FS.league();
  if (d.status !== 'ok' || st.status !== 'ok' || !t) return;
  const S = st.data, N = Math.max(2, S.length), rk = Object.fromEntries(S.map((r) => [r.team, r.rank]));
  const L = d.data.filter((x) => x.league === lg && x.team === t).slice(0, 10);
  if (!L.length) { FS.msg(box, 'fs-note', 'Bu takımın sıradaki lig maçları bulunamadı.'); return; }
  const diff = (x) => { const r = rk[x.opp]; return r ? (N - r) / (N - 1) + (x.ha === 'A' ? 0.15 : 0) : null; };
  const lvl = (v) => (v == null ? 'na' : v >= 0.75 ? 'zor' : v >= 0.42 ? 'orta' : 'kolay');
  const AD = { zor: 'zor', orta: 'orta', kolay: 'kolay', na: '?' };
  const f5 = L.slice(0, 5).map(diff).filter((v) => v != null);
  if (f5.length) { const m = f5.reduce((a, b) => a + b, 0) / f5.length; box.append(FS.el('p', 'fs-tksum ' + lvl(m), `Sıradaki ${f5.length} maçın ortalama zorluğu: ${AD[lvl(m)]}`)); }
  const g = FS.el('div', 'fs-takvim');
  L.forEach((x) => {
    const v = diff(x), ts = Date.parse(x.date + ':00Z'), c = FS.el('div', 'tk ' + lvl(v));
    const when = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Istanbul' }).format(ts);
    c.append(FS.el('span', 'dt', when), FS.el('span', 'ha', x.ha === 'H' ? '🏠 İç saha' : '✈️ Deplasman'));
    const o = FS.el('div', 'op'); o.append(FS.badgeEl(x.opp), FS.el('b', '', x.opp));
    c.append(o, FS.el('span', 'rk', rk[x.opp] ? `${rk[x.opp]}. sırada · ${AD[lvl(v)]}` : 'sıra yok'));
    if (rk[x.opp]) { c.style.cursor = 'pointer'; c.onclick = () => { dash.setParams({ rakip: x.opp }); FS.go('kars'); }; }
    g.append(c);
  });
  box.append(g, FS.el('p', 'fs-note', '🟢 kolay · 🟡 orta · 🔴 zor: rakibin bugünkü sırası, deplasman maçı biraz daha zor sayılır. Bir maça tıklayınca iki takım karşılaştırılır.'));
});
document.addEventListener('click', (e) => { if (FS.kuponAcik && !e.target.closest('.fs-kupon') && !e.target.closest('.fs-kchips')) { FS.kuponAcik = false; dash.draw('kupon'); } });

// Canlı saha: maç oynanırken (ve bittikten sonra) ESPN'in maç akışı. Büyük liglerde şutlar sahadaki yerleriyle gelir,
// diğerlerinde yalnızca goller, kartlar ve değişiklikler. Pencere açıkken 30 saniyede bir yenilenir.
FS.akis = {};
FS.akisFetch = (r, eid) => {
  const slug = FS.SLUG[r.league], c = FS.akis[eid], now = Date.now();
  if (!eid || !slug || (c && (c.busy || now - c.at < (r.state === 'in' ? 30e3 : 10 * 60e3)))) return;
  FS.akis[eid] = { ...(c || {}), busy: true, at: now };
  fetch(`https://site.web.api.espn.com/apis/site/v2/sports/soccer/${slug}/summary?event=${eid}`).then((x) => (x.ok ? x.json() : Promise.reject(x.status))).then((j) => {
    const comp = ((j.header || {}).competitions || [])[0] || {}, side = {};
    (comp.competitors || []).forEach((t) => { side[(t.team || {}).displayName] = t.homeAway === 'home' ? 'h' : 'a'; side[(t.team || {}).id] = t.homeAway === 'home' ? 'h' : 'a'; });
    const plays = [], seen = new Set();
    const take = (p) => {
      if (!p || !p.type || seen.has(p.id)) return;
      seen.add(p.id);
      const t = p.team || {}, s = side[t.id] || side[t.displayName];
      plays.push({ id: p.id, type: p.type.text || '', s, min: Math.floor(((p.clock || {}).value || 0) / 60) + 1, clk: (p.clock || {}).displayValue || '', per: (p.period || {}).number || 1,
        who: (((p.participants || [])[0] || {}).athlete || {}).displayName || '', who2: (((p.participants || [])[1] || {}).athlete || {}).displayName || '',
        x: p.fieldPositionX, y: p.fieldPositionY });
    };
    (j.commentary || []).forEach((c2) => take(c2.play));
    (j.keyEvents || []).forEach(take);
    plays.sort((a, b) => a.min - b.min || a.per - b.per);
    const ros = {};
    (j.rosters || []).forEach((t) => {
      const sd = t.homeAway === 'home' ? 'h' : 'a';
      ros[sd] = { form: t.formation || '', pl: (t.roster || []).map((x) => {
        const st = {}, a = x.athlete || {};
        (x.stats || []).forEach((y) => { st[y.name] = +y.value || 0; });
        return { id: a.id, name: a.displayName || '', short: a.shortName || a.displayName || '', no: x.jersey || '', pos: (x.position || {}).abbreviation || '', st0: !!x.starter, subIn: !!x.subbedIn, subOut: !!x.subbedOut, fp: +x.formationPlace || 0, st };
      }) };
    });
    const gi = j.gameInfo || {}, vn = gi.venue || {}, ad = vn.address || {};
    const ofc = (gi.officials || []).find((o) => /referee/i.test(((o.position || {}).displayName || (o.position || {}).name || '')) && !/assist|fourth|video|var/i.test(((o.position || {}).displayName || ''))) || (gi.officials || [])[0];
    const venue = vn.fullName ? vn.fullName + (ad.city ? ', ' + ad.city : '') : '', refE = ofc ? ofc.displayName || ofc.fullName || '' : '';
    FS.akis[eid] = { at: Date.now(), plays, ros, ok: true, venue, ref: refE, att: gi.attendance || 0 };
    if (FS.detayOpen) dash.draw('mac-detay');
    if (FS.view === 'canli') dash.draw('canli-liste');
  }).catch(() => { FS.akis[eid] = { at: Date.now(), plays: [], ok: false }; });
};
FS.AKT = [[/own goal/i, 'Kendi kalesine gol', 'og'], [/^goal|penalty - scored/i, 'Gol', 'goal'], [/on target|saved/i, 'İsabetli şut', 'on'], [/woodwork|hit the (post|bar)/i, 'Direkten döndü', 'wood'], [/off target|missed/i, 'İsabetsiz şut', 'off'],
  [/blocked/i, 'Engellenen şut', 'blk'], [/corner/i, 'Korner', 'cor'], [/red card/i, 'Kırmızı kart', 'red'], [/yellow card/i, 'Sarı kart', 'yel'], [/substitution/i, 'Oyuncu değişikliği', 'sub'],
  [/offside/i, 'Ofsayt', 'ofs'], [/foul|handball/i, 'Faul', 'foul'], [/penalty/i, 'Penaltı', 'pen'], [/var/i, 'VAR', 'var']];
FS.akT = (t) => { for (const [re, tr, k] of FS.AKT) if (re.test(t)) return { tr, k }; return { tr: t, k: '' }; };
FS.SVG = 'http://www.w3.org/2000/svg';
FS.sv = (tag, at, txt) => { const e = document.createElementNS(FS.SVG, tag); Object.entries(at || {}).forEach(([k, v]) => e.setAttribute(k, v)); if (txt != null) e.textContent = txt; return e; };
FS.sahaBox = (r, o) => {
  o = o || { pitch: 1, mom: 1, tl: 1, rec: 1 };
  if (r.state !== 'in' && r.state !== 'post') return null;
  const eid = FS.eidOf(r);
  if (!eid || !FS.SLUG[r.league]) return null;
  FS.akisFetch(r, eid);
  const A = FS.akis[eid];
  const w = FS.el('div', 'fs-saha' + (o.mini ? ' mini' : ''));
  if (!o.mini && o.pitch) w.append(FS.el('div', 'hd', r.state === 'in' ? `📺 Canlı saha · ${r.clock || ''}` : '📺 Maçın sahası'));
  if (!A || (!A.ok && A.busy)) { if (o.mini) return null; w.append(FS.el('p', 'fs-note', 'Maç akışı yükleniyor…')); return w; }
  if (!A.ok) return null;
  const P = A.plays.map((p) => ({ ...p, ...FS.akT(p.type) }));
  const nowMin = r.state === 'in' ? Math.max(1, FS.dk(r.clock)) : Math.max(90, ...P.map((p) => p.min));
  const HC = 'var(--blue)', AC = 'var(--gold)', col = (s) => (s === 'h' ? HC : AC);
  const shots = P.filter((p) => ['goal', 'on', 'off', 'wood', 'blk', 'cor'].includes(p.k) && p.x != null && p.y != null && p.s);
  if (o.mini && !shots.length) return null;
  // 1) Saha: ev sahibi sağa, deplasman sola hücum eder
  if (o.pitch && shots.length) {
    const svg = FS.sv('svg', { viewBox: '-2 -2 109 72', class: 'pitch', role: 'img', 'aria-label': 'Şutların sahadaki yerleri' });
    const ln = { fill: 'none', stroke: 'rgba(255,255,255,.75)', 'stroke-width': '.35' };
    svg.append(FS.sv('rect', { x: -2, y: -2, width: 109, height: 72, class: 'grass' }));
    for (let i = 0; i < 10; i++) if (i % 2) svg.append(FS.sv('rect', { x: i * 10.5, y: 0, width: 10.5, height: 68, fill: 'rgba(255,255,255,.04)' }));
    svg.append(FS.sv('rect', { x: 0, y: 0, width: 105, height: 68, ...ln }), FS.sv('line', { x1: 52.5, y1: 0, x2: 52.5, y2: 68, ...ln }), FS.sv('circle', { cx: 52.5, cy: 34, r: 9.15, ...ln }), FS.sv('circle', { cx: 52.5, cy: 34, r: .5, fill: 'rgba(255,255,255,.75)' }));
    [0, 1].forEach((sd) => {
      const X = (v) => (sd ? 105 - v : v);
      svg.append(FS.sv('rect', { x: sd ? 105 - 16.5 : 0, y: 13.85, width: 16.5, height: 40.3, ...ln }), FS.sv('rect', { x: sd ? 105 - 5.5 : 0, y: 24.85, width: 5.5, height: 18.3, ...ln }),
        FS.sv('circle', { cx: X(11), cy: 34, r: .5, fill: 'rgba(255,255,255,.75)' }), FS.sv('rect', { x: sd ? 105 : -1.6, y: 30.34, width: 1.6, height: 7.32, ...ln }));
    });
    svg.append(FS.sv('text', { x: 3, y: 66, class: 'lb' }, `${r.home} →`), FS.sv('text', { x: 102, y: 66, class: 'lb', 'text-anchor': 'end' }, `← ${r.away}`));
    const last = shots[shots.length - 1];
    shots.forEach((p) => {
      const x = p.s === 'h' ? p.x : 100 - p.x, y = p.s === 'h' ? p.y : 100 - p.y, cx = (x / 100) * 105, cy = (y / 100) * 68;
      const g = FS.sv('g', { class: 'mk ' + p.k + (p === last && r.state === 'in' ? ' last' : '') });
      if (p.k === 'goal') g.append(FS.sv('circle', { cx, cy, r: 2.3, fill: col(p.s), stroke: '#fff', 'stroke-width': '.6' }), FS.sv('text', { x: cx, y: cy + 1.1, 'text-anchor': 'middle', class: 'gl' }, '⚽'));
      else if (p.k === 'on') g.append(FS.sv('circle', { cx, cy, r: 1.5, fill: col(p.s), stroke: '#fff', 'stroke-width': '.3' }));
      else if (p.k === 'wood') g.append(FS.sv('path', { d: `M${cx} ${cy - 2}L${cx + 2} ${cy}L${cx} ${cy + 2}L${cx - 2} ${cy}Z`, fill: col(p.s), stroke: '#fff', 'stroke-width': '.5' }));
      else if (p.k === 'off') g.append(FS.sv('circle', { cx, cy, r: 1.4, fill: 'none', stroke: col(p.s), 'stroke-width': '.6' }));
      else if (p.k === 'blk') g.append(FS.sv('rect', { x: cx - 1, y: cy - 1, width: 2, height: 2, fill: col(p.s), opacity: .8 }));
      else g.append(FS.sv('path', { d: `M${cx - 1.2} ${cy + 1}L${cx} ${cy - 1.2}L${cx + 1.2} ${cy + 1}Z`, fill: col(p.s), opacity: .85 }));
      g.append(FS.sv('title', {}, `${p.clk} ${p.tr}${p.who ? ' · ' + p.who : ''} (${p.s === 'h' ? r.home : r.away})`));
      svg.append(g);
    });
    w.append(svg);
    if (o.mini) {
      const lp = P.filter((p) => p.k && !['foul', 'ofs'].includes(p.k) && p.s).pop();
      if (lp) w.append(FS.el('div', 'mln', `${lp.clk || lp.min + "'"} ${lp.tr}${lp.who ? ' · ' + lp.who : ''} (${lp.s === 'h' ? r.home : r.away})`));
      return w;
    }
    const lg = FS.el('div', 'lgd');
    [['h', r.home], ['a', r.away]].forEach(([s, n]) => { const t = FS.el('span', 'tm'); const d = FS.el('i'); d.style.background = col(s); t.append(d, document.createTextNode(n)); lg.append(t); });
    lg.append(FS.el('span', '', '⚽ gol · ● isabetli · ◆ direkten döndü · ○ isabetsiz · ■ engellenen · ▲ korner'));
    w.append(lg);
  }
  // 2) Baskı grafiği: 5 dakikalık dilimlerde şut ve kornerler (üst ev sahibi, alt deplasman)
  const WT = { goal: 5, on: 3, wood: 3, off: 2, blk: 1.5, cor: 1 }, att = P.filter((p) => WT[p.k] && p.s);
  if (o.mom && att.length >= 6) {
    const N = Math.ceil(Math.max(90, nowMin) / 5), B = Array.from({ length: N }, () => [0, 0]);
    att.forEach((p) => { const i = Math.min(N - 1, Math.floor((p.min - 1) / 5)); B[i][p.s === 'h' ? 0 : 1] += WT[p.k]; });
    const mx = Math.max(4, ...B.flat()), W = 300, H = 74, bw = W / N;
    const svg = FS.sv('svg', { viewBox: `0 0 ${W} ${H + 12}`, class: 'mom', role: 'img', 'aria-label': 'Baskı grafiği' });
    svg.append(FS.sv('line', { x1: 0, y1: H / 2, x2: W, y2: H / 2, stroke: 'currentColor', 'stroke-opacity': .25 }));
    B.forEach(([h, a], i) => {
      if (h) svg.append(FS.sv('rect', { x: i * bw + 1, y: H / 2 - (h / mx) * (H / 2 - 2), width: bw - 2, height: (h / mx) * (H / 2 - 2), fill: HC, rx: 1.5 }));
      if (a) svg.append(FS.sv('rect', { x: i * bw + 1, y: H / 2, width: bw - 2, height: (a / mx) * (H / 2 - 2), fill: AC, rx: 1.5 }));
    });
    P.filter((p) => p.k === 'goal' || p.k === 'og').forEach((p) => { const x = Math.min(W - 4, ((p.min - 0.5) / (N * 5)) * W); svg.append(FS.sv('text', { x, y: (p.k === 'og' ? p.s !== 'h' : p.s === 'h') ? 9 : H - 2, 'text-anchor': 'middle', class: 'gl2' }, '⚽')); });
    if (r.state === 'in') { const x = Math.min(W, (nowMin / (N * 5)) * W); svg.append(FS.sv('line', { x1: x, y1: 0, x2: x, y2: H, class: 'now' })); }
    [0, 45, 90].forEach((m) => svg.append(FS.sv('text', { x: Math.min(W - 8, (m / (N * 5)) * W + (m ? 0 : 2)), y: H + 10, class: 'ax' }, m + "'")));
    const box = FS.el('div', 'momw');
    box.append(FS.el('div', 'sub', `Baskı: hangi takım ne zaman yüklendi (şut ve kornerler) · üstte ${r.home}, altta ${r.away}`), svg);
    w.append(box);
  }
  // 3) Zaman çizelgesi: goller, kartlar, değişiklikler
  const ev = P.filter((p) => ['goal', 'og', 'wood', 'yel', 'red', 'sub', 'pen', 'var'].includes(p.k) && p.s);
  if (o.tl && ev.length) {
    const tl = FS.el('div', 'tl'), span = Math.max(90, nowMin);
    tl.append(FS.el('span', 'axis'));
    const prog = FS.el('span', 'prog'); prog.style.width = Math.min(100, (nowMin / span) * 100) + '%'; tl.append(prog);
    [0, 45, 90].forEach((m) => { const t = FS.el('span', 'tk', m + "'"); t.style.left = (m / span) * 100 + '%'; tl.append(t); });
    const IC = { goal: '⚽', og: '⚽', wood: '🥅', yel: '🟨', red: '🟥', sub: '🔁', pen: '🎯', var: '📺' };
    ev.forEach((p) => {
      const top = p.k === 'og' ? p.s !== 'h' : p.s === 'h';
      const e = FS.el('span', 'ev ' + (top ? 'up' : 'dn') + ' ' + p.k, IC[p.k]);
      e.style.left = Math.min(98, Math.max(1, ((p.min - 0.5) / span) * 100)) + '%';
      e.title = `${p.clk} ${p.tr}: ${p.k === 'sub' ? `${p.who} girdi${p.who2 ? ', ' + p.who2 + ' çıktı' : ''}` : p.who} (${p.s === 'h' ? r.home : r.away})`;
      tl.append(e);
    });
    const tw = FS.el('div', 'tlw');
    const nm = FS.el('div', 'tln'); nm.append(FS.el('span', '', `Üstte ${r.home}, altta ${r.away}`));
    tw.append(nm, tl);
    w.append(tw);
  }
  // 4) Son olaylar
  const rec = P.filter((p) => p.k && p.k !== 'foul' && p.s).slice(-5).reverse();
  if (o.rec && rec.length) {
    const ul0 = FS.el('div', 'sub', r.state === 'in' ? 'Son olaylar' : 'Maçın son olayları');
    w.append(ul0);
    const ul = FS.el('div', 'rec');
    rec.forEach((p, i) => {
      const d = FS.el('div', 'it' + (i === 0 && r.state === 'in' ? ' new' : ''));
      const dot = FS.el('i'); dot.style.background = col(p.s);
      d.append(FS.el('b', '', p.clk || p.min + "'"), dot, FS.el('span', '', `${p.tr}${p.who ? ' · ' + (p.k === 'sub' ? `${p.who} girdi${p.who2 ? ', ' + p.who2 + ' çıktı' : ''}` : p.who) : ''}`), FS.el('small', '', p.s === 'h' ? r.home : r.away));
      ul.append(d);
    });
    w.append(ul);
  }
  if (!w.querySelector('svg, .rec, .tl')) { if (!o.pitch) return null; }
  if (!shots.length && !ev.length && !rec.length) w.append(FS.el('p', 'fs-note', r.state === 'in' ? 'Henüz önemli bir olay yok.' : 'Bu maç için akış bilgisi yok.'));
  else if (!shots.length && o.pitch) w.append(FS.el('p', 'fs-note', 'Bu ligde ESPN şutların sahadaki yerini vermiyor; goller, kartlar ve değişiklikler gösteriliyor.'));
  return w;
};

// Direkten dönen şutlar (ESPN anlatımından): { hwd, awd }
FS.woodOf = (r) => {
  const A = FS.akis[FS.eidOf(r)];
  if (!A || !A.ok) return {};
  const P = A.plays.filter((p) => FS.akT(p.type).k === 'wood');
  return { hwd: P.filter((p) => p.s === 'h').length, awd: P.filter((p) => p.s === 'a').length };
};

// Özet sekmesi: en önemli 4-5 sayı, büyük ve sade
FS.ozetStats = (r) => {
  const n = (v) => (FS.has(v) ? +v : 0);
  const w = FS.el('div', 'fs-oz');
  const it = [['Topla oynama', n(r.hpos), n(r.apos), '%'], ['Şut', n(r.hsh), n(r.ash)], ['İsabetli', n(r.hsot), n(r.asot)], ['Korner', n(r.hcor), n(r.acor)]];
  if (n(r.hwd) + n(r.awd)) it.push(['Direkten', n(r.hwd), n(r.awd)]);
  if (n(r.hrc) + n(r.arc)) it.push(['Kırmızı', n(r.hrc), n(r.arc)]);
  if (it.slice(0, 4).every(([, a, b]) => a + b === 0)) return FS.el('p', 'fs-note', r.state === 'in' ? 'İstatistikler maç ilerledikçe gelecek.' : 'Bu maç için istatistik yok.');
  it.forEach(([k, a, b, u]) => {
    const c = FS.el('div', 'c');
    c.append(FS.el('b', a > b ? 'up' : '', (u || '') + a), FS.el('span', 'k', k), FS.el('b', b > a ? 'up' : '', (u || '') + b));
    w.append(c);
  });
  return w;
};

// Oyuncu puanı: bizim hesabımız (ESPN'in maç istatistiklerinden), 3-10 arası
FS.lineOf = (pos) => (/^G/.test(pos) ? 0 : /^DM/.test(pos) ? 2 : /^(CD|CB|LB|RB|LWB|RWB|SW|D)/.test(pos) ? 1 : /^(AM|LW|RW)/.test(pos) ? 4 : /^(F|CF|ST|S$)/.test(pos) ? 5 : 3);
FS.puan = (pl, mins, gf, ga, wood) => {
  if (!mins) return null;
  const s = pl.st, g = s.totalGoals || 0, sh = s.totalShots || 0, sot = s.shotsOnTarget || 0, gc = s.goalsConceded || 0;
  const L = pl.posL, gk = L === 0, df = L === 1;
  let v = 6 + (gk || df ? 1.2 : 1) * g + 0.7 * (s.goalAssists || 0) + 0.2 * sot + 0.05 * Math.max(0, sh - sot) + 0.15 * wood + 0.08 * (s.foulsSuffered || 0)
    - 0.08 * (s.foulsCommitted || 0) - 0.4 * (s.yellowCards || 0) - 1.5 * (s.redCards || 0) - 1 * (s.ownGoals || 0) - 0.1 * (s.offsides || 0);
  if (gk) v += 0.25 * (s.saves || 0) - 0.35 * gc + (gc === 0 && mins >= 60 ? 0.6 : 0);
  else if (df) v += -0.2 * gc + (gc === 0 && mins >= 60 ? 0.4 : 0);
  v += gf > ga ? 0.3 : gf < ga ? -0.2 : 0;
  v = 6 + (v - 6) * Math.min(1, Math.max(0.35, mins / 60));
  return Math.max(3, Math.min(10, Math.round(v * 10) / 10));
};
FS.pCls = (v) => (v == null ? '' : v >= 8 ? 'p8' : v >= 7 ? 'p7' : v >= 6.3 ? 'p6' : 'p5');

// Kadrolar: dizilişe göre saha, ilk 11 ve yedekler, puanlar; oyuncuya tıklayınca ayrıntı
FS.kadroBox = (r) => {
  const eid = FS.eidOf(r), w = FS.el('div', 'fs-kadro');
  if (!eid || !FS.SLUG[r.league]) { w.append(FS.el('p', 'fs-note', 'Bu lig için kadro bilgisi yok.')); return w; }
  FS.akisFetch(r, eid);
  const A = FS.akis[eid];
  if (!A || (!A.ok && A.busy) || (A.busy && !A.ros)) { w.append(FS.el('p', 'fs-note', 'Kadrolar yükleniyor…')); return w; }
  if (!A.ok) { w.append(FS.el('p', 'fs-note', 'Kadro bilgisi şu an alınamadı; biraz sonra tekrar denenecek.')); return w; }
  if (!A.ros || !A.ros.h || !A.ros.h.pl.length) { w.append(FS.el('p', 'fs-note', 'Kadrolar henüz açıklanmadı. İlk 11\'ler genelde maçtan yaklaşık 1 saat önce gelir.')); return w; }
  const live = r.state === 'in' || r.state === 'post', P = A.plays.map((p) => ({ ...p, ...FS.akT(p.type) }));
  const nowMin = r.state === 'in' ? Math.max(1, FS.dk(r.clock)) : r.state === 'post' ? Math.max(90, ...P.map((p) => p.min)) : 0;
  const goals = { h: +(r.hg || 0), a: +(r.ag || 0) };
  const T = {};
  ['h', 'a'].forEach((sd) => {
    const R = A.ros[sd] || { pl: [], form: '' };
    const pl = R.pl.map((x) => {
      const p = { ...x, sd, posL: FS.lineOf(x.pos === 'SUB' ? '' : x.pos) };
      if (x.pos === 'SUB') p.posL = 3;
      const inn = P.find((q) => q.k === 'sub' && q.who === x.name), out = P.find((q) => q.k === 'sub' && q.who2 === x.name), red = P.find((q) => q.k === 'red' && q.who === x.name);
      const from = x.st0 ? 0 : inn ? inn.min : x.subIn ? null : null, to = out ? out.min : red ? red.min : nowMin;
      p.inn = inn ? inn.min : null; p.out = out ? out.min : null;
      p.mins = live && from != null ? Math.max(1, to - from) : 0;
      p.wood = P.filter((q) => q.k === 'wood' && q.who === x.name).length;
      p.rt = live ? FS.puan(p, p.mins, goals[sd], goals[sd === 'h' ? 'a' : 'h'], p.wood) : null;
      return p;
    });
    T[sd] = { form: R.form, xi: pl.filter((p) => p.st0), bench: pl.filter((p) => !p.st0), name: sd === 'h' ? r.home : r.away };
  });
  const all = [...T.h.xi, ...T.h.bench, ...T.a.xi, ...T.a.bench];
  const sel = all.find((p) => p.id === FS.oyuncu);
  const pick = (p) => { FS.oyuncu = FS.oyuncu === p.id ? null : p.id; if (FS.oyuncu) FS.athFetch(p.id); dash.draw('mac-detay'); };
  const HC = 'var(--blue)', AC = 'var(--gold)';
  // Saha
  const svg = FS.sv('svg', { viewBox: '-2 -2 109 72', class: 'lpitch', role: 'img', 'aria-label': 'İlk 11 dizilişleri' });
  const ln = { fill: 'none', stroke: 'rgba(255,255,255,.6)', 'stroke-width': '.35' };
  svg.append(FS.sv('rect', { x: -2, y: -2, width: 109, height: 72, class: 'grass' }), FS.sv('rect', { x: 0, y: 0, width: 105, height: 68, ...ln }), FS.sv('line', { x1: 52.5, y1: 0, x2: 52.5, y2: 68, ...ln }), FS.sv('circle', { cx: 52.5, cy: 34, r: 9.15, ...ln }));
  [0, 1].forEach((sd) => svg.append(FS.sv('rect', { x: sd ? 105 - 16.5 : 0, y: 13.85, width: 16.5, height: 40.3, ...ln })));
  ['h', 'a'].forEach((sd) => {
    const xi = T[sd].xi.slice(), gk = xi.filter((p) => p.posL === 0), of = xi.filter((p) => p.posL !== 0).sort((a, b) => a.posL - b.posL || a.fp - b.fp);
    let lines = String(T[sd].form || '').split('-').map(Number).filter((x) => x > 0);
    if (lines.reduce((a, b) => a + b, 0) !== of.length) { lines = []; of.forEach((p, i) => { if (!i || p.posL !== of[i - 1].posL) lines.push(0); lines[lines.length - 1]++; }); }
    const rows = [gk]; let k = 0;
    lines.forEach((nn) => { rows.push(of.slice(k, k + nn)); k += nn; });
    const lat = (pos) => (/-L$|^L/.test(pos) ? 0 : /-R$|^R/.test(pos) ? 2 : 1);
    rows.forEach((row, i) => {
      row.sort((a, b) => lat(a.pos) - lat(b.pos) || a.fp - b.fp);
      const x0 = i === 0 ? 4.5 : 14 + ((i - 1) * 35) / Math.max(1, rows.length - 2), X = sd === 'h' ? x0 : 105 - x0;
      row.forEach((p, j) => {
        let y = (68 * (j + 1)) / (row.length + 1);
        if (sd === 'a') y = 68 - y;
        const g = FS.sv('g', { class: 'pl' + (sel === p ? ' on' : ''), tabindex: 0, role: 'button' });
        g.append(FS.sv('circle', { cx: X, cy: y, r: 2.7, fill: sd === 'h' ? HC : AC, stroke: '#fff', 'stroke-width': sel === p ? '.9' : '.4' }),
          FS.sv('text', { x: X, y: y + 1, 'text-anchor': 'middle', class: 'no' }, p.no),
          FS.sv('text', { x: X, y: y + 6, 'text-anchor': 'middle', class: 'nm' }, (p.short || p.name).split(' ').slice(-1)[0].slice(0, 12)));
        if (p.rt != null) { g.append(FS.sv('rect', { x: X + 1.6, y: y - 5.2, width: 5.6, height: 3.2, rx: 0.8, class: 'rt ' + FS.pCls(p.rt) }), FS.sv('text', { x: X + 4.4, y: y - 2.8, 'text-anchor': 'middle', class: 'rtt' }, p.rt.toFixed(1))); }
        const ic = (p.st.totalGoals ? '⚽'.repeat(Math.min(3, p.st.totalGoals)) : '') + (p.st.redCards ? '🟥' : p.st.yellowCards ? '🟨' : '') + (p.out != null ? '🔻' : '');
        if (ic) g.append(FS.sv('text', { x: X - 3.5, y: y + 0.9, 'text-anchor': 'end', class: 'ic' }, ic));
        g.append(FS.sv('title', {}, `${p.no} ${p.name}${p.rt != null ? ' · puan ' + p.rt.toFixed(1) : ''}`));
        g.addEventListener('click', () => pick(p));
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(p); } });
        svg.append(g);
      });
    });
  });
  const hd = FS.el('div', 'fh');
  hd.append(FS.el('span', 'h', `${r.home} ${T.h.form ? '· ' + T.h.form : ''}`), FS.el('span', 'a', `${T.a.form ? T.a.form + ' · ' : ''}${r.away}`));
  w.append(hd, svg);
  if (sel) w.append(FS.oyuncuBox(sel, r, live));
  // Listeler
  const cols = FS.el('div', 'cols');
  ['h', 'a'].forEach((sd) => {
    const c = FS.el('div', 'col ' + sd);
    c.append(FS.el('div', 'ct', T[sd].name));
    const row = (p) => {
      const b = FS.el('button', 'pr' + (sel === p ? ' on' : '') + (!p.st0 && !p.mins ? ' dim' : ''));
      b.type = 'button';
      const ic = [p.st.totalGoals ? '⚽'.repeat(Math.min(3, p.st.totalGoals)) : '', p.st.goalAssists ? '🅰️'.repeat(Math.min(2, p.st.goalAssists)) : '', p.wood ? '🥅' : '', p.st.redCards ? '🟥' : p.st.yellowCards ? '🟨' : '', p.inn != null ? `🔺${p.inn}'` : '', p.out != null ? `🔻${p.out}'` : ''].filter(Boolean).join(' ');
      b.append(FS.el('span', 'no', p.no), FS.el('span', 'nm', p.name), FS.el('span', 'ic', ic), FS.el('span', 'rt ' + FS.pCls(p.rt), p.rt != null ? p.rt.toFixed(1) : ''));
      b.onclick = () => pick(p);
      return b;
    };
    T[sd].xi.forEach((p) => c.append(row(p)));
    if (T[sd].bench.length) { c.append(FS.el('div', 'bt', 'Yedekler')); T[sd].bench.forEach((p) => c.append(row(p))); }
    cols.append(c);
  });
  w.append(cols);
  w.append(FS.el('p', 'fs-note sm', (live ? `Puanlar ${r.state === 'in' ? 'maç içinde her 30 saniyede güncellenir; maç bitince son puan kalır' : 'maç sonu puanıdır'}. ` : '') +
    'Puan bizim hesabımızdır (gol, asist, şut, kurtarış, yenilen gol, kart, faul ve oynanan süreden), resmî bir puan değildir. Oyuncuya tıklayınca yaşı, boyu, uyruğu ve oynadığı kulüpler açılır. Piyasa değeri için ücretsiz ve izinli bir kaynak olmadığından gösterilmiyor; biliniyorsa transfer bedeli yazılır.'));
  return w;
};

// Oyuncu ayrıntısı (ESPN oyuncu servisi; ilk tıklamada bir kez alınır)
FS.ath = {}; FS.tnm = {};
FS.athFetch = (id) => {
  if (!id || (FS.ath[id] && (FS.ath[id].ok || FS.ath[id].busy))) return;
  FS.ath[id] = { busy: true };
  const H = 'https://sports.core.api.espn.com/v2/sports/soccer/';
  const J = (u) => fetch(u.replace(/^http:/, 'https:')).then((x) => (x.ok ? x.json() : Promise.reject(x.status)));
  const tid = (o) => (((o || {}).$ref || '').match(/teams\/(\d+)/) || [])[1];
  const team = (t) => (FS.tnm[t] ? Promise.resolve() : J(H + 'teams/' + t).then((j) => { FS.tnm[t] = j.shortDisplayName || j.displayName || '?'; }).catch(() => { FS.tnm[t] = '?'; }));
  Promise.all([J(H + 'athletes/' + id), J(H + 'athletes/' + id + '/transactions?limit=50').catch(() => ({ items: [] }))]).then(([a, tr]) => {
    const items = (tr.items || []).slice().sort((x, y) => (x.date < y.date ? -1 : 1));
    const ids = [...new Set(items.flatMap((x) => [tid(x.from), tid(x.to)]).filter(Boolean))];
    return Promise.all(ids.map(team)).then(() => {
      const kar = [];
      items.forEach((x, i) => {
        const f = tid(x.from), t = tid(x.to);
        if (i === 0 && f) kar.push({ t: FS.tnm[f], y: '' });
        if (t && !(kar.length && kar[kar.length - 1].t === FS.tnm[t])) kar.push({ t: FS.tnm[t], y: (x.date || '').slice(0, 4), loan: /loan/i.test(x.type || ''), fee: /\d/.test(x.displayAmount || '') ? x.displayAmount : '' });
      });
      const bp = a.birthPlace || {};
      FS.ath[id] = { ok: true, age: a.age, dob: (a.dateOfBirth || '').slice(0, 10), cm: a.height ? Math.round(a.height * 2.54) : null, kg: a.weight ? Math.round(a.weight * 0.4536) : null,
        bp: [bp.city, bp.state, bp.country].filter(Boolean).join(', '), cit: a.citizenship || '', kar };
    });
  }).catch(() => { FS.ath[id] = { ok: false, at: Date.now() }; }).finally(() => { if (FS.detayOpen) dash.draw('mac-detay'); if (FS.araCiz) FS.araCiz(); if (FS.view === 'oyuncu') dash.draw('oyuncu-sayfa'); });
};
FS.POSN = ['Kaleci', 'Defans', 'Ön libero', 'Orta saha', 'Ofansif orta saha', 'Forvet'];
FS.oyuncuBox = (p, r, live) => {
  const b = FS.el('div', 'fs-oyn ' + p.sd);
  const I = FS.ath[p.id] || {};
  const top = FS.el('div', 'ot');
  top.append(FS.el('span', 'no', p.no), FS.el('div', 'nm'));
  top.lastChild.append(FS.el('b', '', p.name), FS.el('span', '', `${p.sd === 'h' ? r.home : r.away} · ${p.pos === 'SUB' ? 'Yedek' : FS.POSN[p.posL]}`));
  if (p.rt != null) { const rt = FS.el('div', 'big ' + FS.pCls(p.rt)); rt.append(FS.el('b', '', p.rt.toFixed(1)), FS.el('small', '', r.state === 'in' ? 'canlı puan' : 'maç puanı')); top.append(rt); }
  const x = FS.el('button', 'x', '✕'); x.type = 'button'; x.title = 'Kapat'; x.onclick = () => { FS.oyuncu = null; dash.draw('mac-detay'); };
  top.append(x);
  b.append(top);
  if (live) {
    const s = p.st, bits = [];
    if (p.mins) bits.push(`${p.mins} dk`);
    if (s.totalGoals) bits.push(`${s.totalGoals} gol`);
    if (s.goalAssists) bits.push(`${s.goalAssists} asist`);
    if (s.totalShots) bits.push(`${s.totalShots} şut (${s.shotsOnTarget || 0} isabetli)`);
    if (p.wood) bits.push(`${p.wood} direkten dönen`);
    if (s.saves) bits.push(`${s.saves} kurtarış`);
    if (p.posL === 0 && p.mins) bits.push(`${s.goalsConceded || 0} yenilen gol`);
    if (s.foulsCommitted) bits.push(`${s.foulsCommitted} faul`);
    if (s.foulsSuffered) bits.push(`${s.foulsSuffered} faule uğradı`);
    if (s.yellowCards) bits.push('sarı kart');
    if (s.redCards) bits.push('kırmızı kart');
    b.append(FS.el('div', 'mt', p.mins ? 'Bu maç: ' + bits.join(' · ') : 'Bu maçta oynamadı.'));
  }
  if (p.id) { const go = FS.el('button', 'fs-btn sm', '📈 Bu sezonki tüm maçları ve istatistikleri →'); go.type = 'button'; go.onclick = () => { FS.detayClose && FS.detayClose(); FS.oyAc(p.id); }; b.append(go); }
  if (I.busy) b.append(FS.el('p', 'fs-note sm', 'Oyuncu bilgisi yükleniyor…'));
  else if (I.ok) {
    const g = FS.el('div', 'og');
    const c = (k, v) => { const d = FS.el('div', 'c'); d.append(FS.el('span', 'k', k), FS.el('b', '', v || '—')); return d; };
    const dob = I.dob ? I.dob.split('-').reverse().join('.') : '';
    g.append(c('Yaş', I.age ? `${I.age}${dob ? ' (' + dob + ')' : ''}` : ''), c('Boy', I.cm ? I.cm + ' cm' : ''), c('Kilo', I.kg ? I.kg + ' kg' : ''), c('Doğum yeri', I.bp || (I.cit ? 'bilinmiyor' : '')), c('Uyruk', I.cit));
    b.append(g);
    if (I.kar.length) {
      const k = FS.el('div', 'kar');
      k.append(FS.el('div', 'k', 'Oynadığı kulüpler'));
      const ol = FS.el('ol', '');
      I.kar.forEach((q) => { const li = FS.el('li', q.loan ? 'loan' : ''); li.append(FS.el('b', '', q.t), FS.el('span', '', [q.y, q.loan ? 'kiralık' : '', q.fee].filter(Boolean).join(' · '))); ol.append(li); });
      k.append(ol);
      b.append(k);
    } else b.append(FS.el('p', 'fs-note sm', 'Kulüp geçmişi ESPN\'de yok.'));
  } else if (I.ok === false) b.append(FS.el('p', 'fs-note sm', 'Oyuncu bilgisi alınamadı.'));
  return b;
};

// Sade liste: gün > lig başlıkları, her satırda saat/durum, iki takım alt alta ve skor
FS.LORD = (r) => { const TR = 'Süper Lig (Türkiye)'; if (r.league === TR || r.hlg === TR || r.alg === TR) return r.league === TR ? 0 : 1; const c = ['Şampiyonlar Ligi', 'Avrupa Ligi', 'Konferans Ligi'].indexOf(r.league); if (c >= 0) return 2 + c; const i = FS.LEAGUES.findIndex(([n]) => n === r.league); return 10 + (i < 0 ? 99 : i); };
FS.macListe = (rows, now) => {
  const w = FS.el('div', 'fs-mliste');
  const days = [...new Set(rows.map((r) => r.day))].sort();
  days.forEach((day) => {
    const R = rows.filter((r) => r.day === day), ad = FS.gunAd(day);
    if (days.length > 1 || FS.tum()) {
      const h = FS.el('h3', 'fs-gunhd' + (ad === 'Dün' ? ' dun' : ''));
      h.append(FS.el('span', 'g', ad), FS.el('span', 'd', FS.dayLbl(day) + (ad === 'Dün' ? ' · biten maçlar' : '')), FS.el('span', 'n', R.length + ' maç'));
      w.append(h);
    }
    const lgs = [...new Set(R.map((r) => r.league))].sort((a, b) => FS.LORD(R.find((r) => r.league === a)) - FS.LORD(R.find((r) => r.league === b)));
    lgs.forEach((lg) => {
      const L = R.filter((r) => r.league === lg), box = FS.el('div', 'lg');
      const hd = FS.el('div', 'lh');
      hd.append(FS.el('span', 'f', L[0].flag), FS.el('b', '', L[0].cup ? lg : lg.replace(/ \(.*\)$/, '')), FS.el('span', 'c', (lg.match(/\((.*)\)$/) || [])[1] || ''), FS.el('span', 'n', String(L.length)));
      box.append(hd);
      L.forEach((r) => {
        const fv = (FS.favRow() || {}).team, isFav = fv && (r.home === fv || r.away === fv);
        const b = FS.el('button', 'mr' + (r.state === 'in' ? ' live' : r.state === 'post' ? ' done' : '') + (isFav ? ' fav' : ''));
        b.type = 'button';
        b.title = 'Maç penceresini aç';
        const t = FS.el('span', 'tm');
        t.append(FS.el('span', '', r.time));
        if (r.state === 'in') t.append(FS.el('b', 'lv', r.clock || 'Canlı'));
        else if (r.state === 'post') t.append(FS.el('small', '', 'Bitti'));
        const g = r.hg != null && r.hg !== '' && (r.state === 'in' || r.state === 'post');
        const win = g ? (+r.hg > +r.ag ? 'h' : +r.hg < +r.ag ? 'a' : '') : '';
        const tms = FS.el('span', 'tms'), scs = FS.el('span', 'scs');
        [['h', r.home, r.hg, r.hRank], ['a', r.away, r.ag, r.aRank]].forEach(([s, n, sc, rk]) => {
          const row = FS.el('span', 'tr' + (win === s ? ' w' : win ? ' l' : ''));
          row.append(FS.badgeEl(n), FS.el('span', 'n', (n === fv ? '⭐ ' : '') + n), FS.el('small', 'rk', rk ? rk + '.' : ''));
          tms.append(row);
          scs.append(FS.el('b', win === s ? 'w' : '', g ? String(sc) : ''));
        });
        const ex = FS.el('span', 'ex');
        if (r.state === 'post' && r.favHit) ex.append(FS.el('small', 'fv ' + (r.favHit === 'evet' ? 'ok' : 'no'), r.favHit === 'evet' ? '✓ favori' : '✗ sürpriz'));
        else if (r.pH != null && r.state !== 'post') ex.append(FS.el('small', 'pr', `1 %${r.pH} · X %${r.pD} · 2 %${r.pA}` + FS.oranStr(r)));
        if (FS.kupon && FS.kupon().some((x) => x.key === r.key)) ex.append(FS.el('small', 'kp', '🎫'));
        b.append(t, tms, scs, ex);
        b.onclick = () => FS.detay(r);
        box.append(b);
      });
      w.append(box);
    });
  });
  return w;
};

// Sol menüdeki ligler: tıklanınca Maçlar yalnızca o ligi gösterir
FS.YANGRP = [
  ['Popüler ligler', ['Süper Lig (Türkiye)', 'Premier League (İngiltere)', 'La Liga (İspanya)', 'Serie A (İtalya)', 'Bundesliga (Almanya)', 'Ligue 1 (Fransa)']],
  ['Avrupa kupaları', ['Şampiyonlar Ligi', 'Avrupa Ligi', 'Konferans Ligi']],
  ['Diğer Avrupa ligleri', ['Eredivisie (Hollanda)', 'Liga Portugal (Portekiz)', 'Pro League (Belçika)', 'Premiership (İskoçya)', 'Super League (Yunanistan)']],
  ['Avrupa 2. ligleri', ['Championship (İngiltere 2)', 'La Liga 2 (İspanya 2)', 'Serie B (İtalya 2)', '2. Bundesliga (Almanya 2)', 'Ligue 2 (Fransa 2)', 'Championship (İskoçya 2)']],
  ['Diğer ülkeler', ['Bundesliga (Avusturya)', 'Superliga (Danimarka)', 'Saudi Pro League (Suudi Arabistan)', 'Série A (Brezilya)', 'MLS (ABD)']],
];
FS.ligSay = () => { const d = dash.data('bugun'), c = {}; (d.status === 'ok' ? d.data : []).forEach((r) => { c[r.league] = (c[r.league] || 0) + 1; }); return c; };
FS.ligSec = (n) => { dash.setParams({ maclig: n }); FS.go('bugun'); };
dash.draw('yan-ligler', (box) => {
  const c = FS.ligSay(), cur = FS.view === 'bugun' ? dash.params().maclig || '' : null, tot = Object.values(c).reduce((a, b) => a + b, 0);
  box.replaceChildren();
  const it = (lbl, ico, n, val, sub) => {
    const b = FS.el('button', 'li' + (n ? '' : ' z'));
    b.type = 'button'; b.title = val || 'Tüm maçlar';
    b.setAttribute('aria-pressed', String(cur === val));
    b.append(FS.el('span', 'f', ico), FS.el('span', 'n', lbl), FS.el('span', 'c', n ? String(n) : ''));
    if (sub) b.append(FS.el('span', 's', sub));
    b.onclick = () => FS.ligSec(val);
    return b;
  };
  box.append(it('Tüm maçlar', '⚽', tot, ''));
  FS.YANGRP.forEach(([g, L]) => {
    box.append(FS.el('div', 'gh', g));
    L.forEach((n) => { const x = FS.LEAGUES.find(([k]) => k === n); if (x) box.append(it(x[2], x[1], c[n] || 0, n, FS.CUPS.has(n) ? '' : (n.match(/\((.*)\)$/) || [])[1])); });
  });
});
dash.draw('lig-mobil', (sel) => {
  const c = FS.ligSay(), cur = dash.params().maclig || '';
  sel.replaceChildren();
  const o = (v, t) => { const e = document.createElement('option'); e.value = v; e.textContent = t; e.selected = v === cur; return e; };
  sel.append(o('', '⚽ Tüm ligler'));
  FS.YANGRP.forEach(([g, L]) => { const og = document.createElement('optgroup'); og.label = g; L.forEach((n) => { const x = FS.LEAGUES.find(([k]) => k === n); if (x) og.append(o(n, `${x[1]} ${x[2]}${c[n] ? ' (' + c[n] + ')' : ''}`)); }); sel.append(og); });
  sel.onchange = () => dash.setParams({ maclig: sel.value });
});

// Arama: maç, takım, hakem ve oyuncu (oyuncular ESPN'in arama servisinden)
FS.nrm = (t) => String(t || '').replace(/ı/g, 'i').replace(/İ/g, 'I').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
(function () {
  const nav = document.querySelector('.fs-nav');
  if (!nav) return;
  const wrap = FS.el('div', 'fs-ara');
  const inp = document.createElement('input');
  inp.type = 'search'; inp.placeholder = '🔍 Maç, takım, hakem, oyuncu ara'; inp.setAttribute('aria-label', 'Ara'); inp.autocomplete = 'off';
  wrap.append(inp);
  const brand = nav.querySelector('.brand');
  if (brand) brand.after(wrap); else nav.prepend(wrap);
  const pan = FS.el('div', 'fs-arapan'); pan.hidden = true; pan.setAttribute('role', 'listbox');
  document.querySelector('.fs').append(pan);
  const S = { q: '', pl: [], plQ: '', sel: null, t: 0 };
  const place = () => { const b = inp.getBoundingClientRect(), w = Math.min(460, innerWidth - 16); pan.style.top = b.bottom + 6 + 'px'; pan.style.left = Math.max(8, Math.min(b.left, innerWidth - w - 8)) + 'px'; pan.style.width = w + 'px'; };
  const close = () => { pan.hidden = true; S.sel = null; };
  const grp = (t) => pan.append(FS.el('div', 'gh', t));
  const row = (ico, a, b2, fn) => { const x = FS.el('button', 'it'); x.type = 'button'; x.append(FS.el('span', 'i', ico), FS.el('span', 'a', a), FS.el('small', 'b', b2 || '')); x.onclick = fn; pan.append(x); return x; };
  FS.araCiz = () => {
    if (pan.hidden) return;
    place();
    pan.replaceChildren();
    const q = FS.nrm(S.q.trim());
    if (S.sel) { pan.append(S.sel()); return; }
    if (q.length < 2) { pan.append(FS.el('p', 'fs-note sm', 'En az 2 harf yaz. Takım, maç, hakem ya da oyuncu adı arayabilirsin.')); return; }
    const has = (t) => FS.nrm(t).includes(q);
    let n = 0;
    const B = dash.data('bugun'), M = dash.data('matches');
    const ms = (B.status === 'ok' ? B.data : []).filter((r) => has(r.home) || has(r.away) || (r.ref && has(r.ref))).slice(0, 6);
    if (ms.length) { grp('Maçlar'); ms.forEach((r) => { n++; row(r.state === 'in' ? '🔴' : '⚽', `${r.home} – ${r.away}`, `${r.flag} ${r.short} · ${r.hg != null && r.state !== 'pre' ? r.hg + '-' + r.ag : (FS.gunAd(r.day) || r.day) + ' ' + r.time}`, () => { close(); FS.detay(r); }); }); }
    const md = M.status === 'ok' ? M.data : [];
    const tm = new Map();
    md.forEach((x) => [x.home, x.away].forEach((t) => { if (has(t) && !tm.has(t)) tm.set(t, x.league); }));
    if (tm.size) { grp('Takımlar'); [...tm].slice(0, 6).forEach(([t, lg]) => { n++; const L = FS.LEAGUES.find(([k]) => k === lg) || [lg, '⚽', lg]; row('🛡️', t, `${L[1]} ${L[2]} · takım sayfası`, () => { close(); inp.value = ''; dash.setParams({ league: lg, team: t, mac: null, rakip: null }); FS.go('takim'); }); }); }
    const RM = FS.refMap(md), rf = Object.keys(RM).filter(has).slice(0, 5);
    if (rf.length) { grp('Hakemler'); rf.forEach((k) => { n++; row('🧑‍⚖️', k, `${RM[k].n} maç · maç başı ${(RM[k].k / RM[k].n).toFixed(1)} kart`, () => { S.sel = () => refBox(k); FS.araCiz(); }); }); }
    grp('Oyuncular');
    if (q.length < 3) pan.append(FS.el('p', 'fs-note sm', 'Oyuncu aramak için en az 3 harf yaz.'));
    else if (S.plQ !== q) pan.append(FS.el('p', 'fs-note sm', 'Oyuncular aranıyor…'));
    else if (!S.pl.length) pan.append(FS.el('p', 'fs-note sm', 'Oyuncu bulunamadı.'));
    else S.pl.forEach((x) => { n++; row('👤', x.name, x.team + ' · oyuncu sayfası', () => { close(); inp.value = ''; S.q = ''; FS.oyAc(x.id); }); });
    if (!n && S.plQ === q && q.length >= 3 && !S.pl.length) pan.prepend(FS.el('p', 'fs-note sm', `"${S.q}" için sonuç yok.`));
  };
  const back = () => { const b = FS.el('button', 'bk', '← Sonuçlara dön'); b.type = 'button'; b.onclick = () => { S.sel = null; FS.araCiz(); }; return b; };
  const refBox = (k) => {
    const w = FS.el('div', 'det'), md = dash.data('matches').data || [], RM = FS.refMap(md)[k] || { n: 0, k: 0 };
    w.append(back(), FS.el('b', 'tt', '🧑‍⚖️ ' + k));
    w.append(FS.el('p', '', `Bu sezon ${RM.n} maç yönetti, maç başı ${RM.n ? (RM.k / RM.n).toFixed(1) : '—'} kart (sarı + kırmızı) çıkardı.`));
    const up = ((dash.data('bugun').data) || []).filter((r) => r.ref === k);
    if (up.length) { w.append(FS.el('div', 'sh', 'Yöneteceği maçlar')); up.forEach((r) => { const x = FS.el('button', 'it'); x.type = 'button'; x.append(FS.el('span', 'i', '⚽'), FS.el('span', 'a', `${r.home} – ${r.away}`), FS.el('small', 'b', `${FS.gunAd(r.day) || r.day} ${r.time}`)); x.onclick = () => { close(); FS.detay(r); }; w.append(x); }); }
    const last = md.filter((x) => x.ref === k).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 6);
    if (last.length) { w.append(FS.el('div', 'sh', 'Son yönettiği maçlar')); last.forEach((x) => w.append(FS.el('div', 'ln', `${x.date.split('-').reverse().join('.')} · ${x.home} ${x.hg}-${x.ag} ${x.away} · ${(+x.hy || 0) + (+x.ay || 0)} 🟨 ${(+x.hr || 0) + (+x.ar || 0) ? (+x.hr || 0) + (+x.ar || 0) + ' 🟥' : ''}`))); }
    return w;
  };
  const plBox = (x) => {
    const w = FS.el('div', 'det'), I = FS.ath[x.id] || {};
    w.append(back(), FS.el('b', 'tt', '👤 ' + x.name), FS.el('small', 'st', x.team));
    if (!I.ok) { w.append(FS.el('p', 'fs-note sm', I.ok === false ? 'Oyuncu bilgisi alınamadı.' : 'Oyuncu bilgisi yükleniyor…')); return w; }
    const g = FS.el('div', 'og'), c = (k, v) => { const d = FS.el('div', 'c'); d.append(FS.el('span', 'k', k), FS.el('b', '', v || '—')); return d; };
    g.append(c('Yaş', I.age ? `${I.age}${I.dob ? ' (' + I.dob.split('-').reverse().join('.') + ')' : ''}` : ''), c('Boy', I.cm ? I.cm + ' cm' : ''), c('Kilo', I.kg ? I.kg + ' kg' : ''), c('Doğum yeri', I.bp || 'bilinmiyor'), c('Uyruk', I.cit));
    w.append(g);
    if (I.kar.length) { w.append(FS.el('div', 'sh', 'Oynadığı kulüpler')); const ol = FS.el('div', 'kar'); I.kar.forEach((q2) => { const li = FS.el('span', 'k' + (q2.loan ? ' loan' : '')); li.append(FS.el('b', '', q2.t), FS.el('small', '', [q2.y, q2.loan ? 'kiralık' : '', q2.fee].filter(Boolean).join(' · '))); ol.append(li); }); w.append(ol); }
    return w;
  };
  const players = (q) => {
    fetch(`https://site.web.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(q)}&type=player&sport=soccer&limit=8`).then((x) => (x.ok ? x.json() : Promise.reject())).then((j) => {
      if (FS.nrm(S.q.trim()) !== q) return;
      S.pl = (j.items || []).filter((x) => x.sport === 'soccer').slice(0, 8).map((x) => ({ id: x.id, name: x.displayName, team: ((x.teamRelationships || [])[0] || {}).displayName || '' }));
      S.plQ = q; FS.araCiz();
    }).catch(() => { S.pl = []; S.plQ = q; FS.araCiz(); });
  };
  inp.addEventListener('input', () => {
    S.q = inp.value; S.sel = null; pan.hidden = !S.q.trim(); FS.araCiz();
    clearTimeout(S.t);
    const q = FS.nrm(S.q.trim());
    if (q.length >= 3) S.t = setTimeout(() => players(q), 350);
  });
  inp.addEventListener('focus', () => { if (S.q.trim()) { pan.hidden = false; FS.araCiz(); } });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Escape') { close(); inp.blur(); } });
  document.addEventListener('click', (e) => { if (!pan.hidden && e.target.isConnected && !pan.contains(e.target) && e.target !== inp) close(); });
  addEventListener('resize', () => { if (!pan.hidden) place(); });
  addEventListener('scroll', () => { if (!pan.hidden) place(); }, { passive: true });
})();

// Maç öncesi tahmin: soru-cevap biçiminde, sade
FS.ihtimal = (v) => (v == null ? '' : v >= 65 ? 'büyük ihtimalle evet' : v >= 55 ? 'olması biraz daha olası' : v >= 45 ? 'yarı yarıya' : v >= 35 ? 'pek olası değil' : 'düşük ihtimal');
FS.tahminBox = (r) => {
  const D = FS.dec, w = FS.el('div', 'fs-tah');
  const kz = FS.el('div', 'kz');
  kz.append(FS.el('div', 'q', '🏆 Kim kazanır?'));
  if (r.pH != null) {
    const bar = FS.el('div', 'bar');
    [[r.home + ' kazanır', r.pH, 'h', r.home], ['Beraberlik', r.pD, 'd'], [r.away + ' kazanır', r.pA, 'a', r.away]].forEach(([l, v, c, tm]) => {
      const sg = FS.el('div', 'sg ' + c); sg.style.flexGrow = String(Math.max(v, 14));
      const tp = FS.el('span', 'tp'); if (tm) tp.append(FS.badgeEl(tm)); tp.append(FS.el('b', '', '%' + v));
      sg.append(tp, FS.el('span', '', l));
      bar.append(sg);
    });
    kz.append(bar);
    const mx = Math.max(r.pH, r.pD, r.pA), who = mx === r.pH ? r.home : mx === r.pA ? r.away : null;
    kz.append(FS.el('p', 'an', who ? (mx >= 55 ? `${who} açık favori.` : mx >= 42 ? `${who} biraz önde görünüyor.` : 'Çok dengeli bir maç; sonuç her şeye açık.') : 'Beraberlik en olası sonuç görünüyor.'));
  } else kz.append(FS.el('p', 'an', 'Bu maç için bahis oranı yok, kazanma ihtimali hesaplanamadı.'));
  w.append(kz);
  const fv = FS.favoriBox(r);
  if (fv) w.append(fv);
  let sb = null; try { sb = FS.simBox(r); } catch (e) { console.error('simBox', e); }
  if (sb) w.append(sb);
  const ls = FS.el('div', 'ls');
  const q = (ico, soru, cevap, alt, pct) => {
    const it = FS.el('div', 'it');
    it.append(FS.el('span', 'i', ico));
    const t = FS.el('div', 't');
    t.append(FS.el('span', 'q', soru), FS.el('b', '', cevap));
    if (alt) t.append(FS.el('small', '', alt));
    it.append(t);
    if (pct != null) { const m = FS.el('span', 'm'); const f = FS.el('i'); f.style.width = Math.min(100, pct) + '%'; m.append(f, FS.el('em', '', '%' + pct)); it.append(m); }
    ls.append(it);
  };
  const o3 = r.pO25 ?? r.o25;
  q('⚽', 'Kaç gol olur?', `Ortalama ${D(r.xgT)} gol bekleniyor`, `${r.home} ${D(r.xgH)} · ${r.away} ${D(r.xgA)}`);
  if (o3 != null) q('🔥', '3 veya daha fazla gol olur mu?', `%${o3} ihtimal: ${FS.ihtimal(o3)}`, r.o25 != null ? `İki takımın bu sezonki maçlarının %${r.o25}'inde 3+ gol oldu` : '', o3);
  if (r.btts != null) q('🤝', 'İki takım da gol atar mı?', `%${r.btts} ihtimal: ${FS.ihtimal(r.btts)}`, 'İki takımın bu sezonki maçlarına göre', r.btts);
  q('🚩', 'Kaç korner olur?', `Yaklaşık ${Math.round(r.xcT)} korner`, `${r.home} ${D(r.xcH)} · ${r.away} ${D(r.xcA)}${r.c95 != null ? ` · 10+ korner ihtimali %${r.c95}` : ''}`);
  q('🟨', 'Kaç kart çıkar?', `Yaklaşık ${Math.round(r.xkT)} kart`, `${r.home} ${D(r.xkH)} · ${r.away} ${D(r.xkA)}${r.k45 != null ? ` · 5+ kart ihtimali %${r.k45}` : ''}`);
  const rec = (x) => { const [g, b, m] = String(x || '').split('-'); return g == null || m == null ? '—' : `${g} galibiyet, ${b} beraberlik, ${m} mağlubiyet`; };
  if (r.homeRec && r.homeRec !== '—') q('🏠', 'Bu sezon evinde ve deplasmanda', `${r.home} evinde: ${rec(r.homeRec)}`, `${r.away} deplasmanda: ${rec(r.awayRec)}`);
  w.append(ls);
  return w;
};

// Canlı yorum: soru-cevap, sade (maç penceresi ve canlı kartlar)
FS.canliBox = (r) => {
  const w = FS.el('div', 'fs-tah fs-cnl'), D = FS.dec, n = (v) => (FS.has(v) ? +v : 0);
  const m = Math.max(1, +r.dk || FS.dk(r.clock) || 1), left = Math.max(0, 90 - m), hg = +r.hg || 0, ag = +r.ag || 0, g = hg + ag;
  const gidis = (v, e) => v + left * (e ? 0.5 * (v / m) + 0.5 * (e / 90) : v / m);
  const sh = [n(r.hsh), n(r.ash)], sot = [n(r.hsot), n(r.asot)], cor = [n(r.hcor), n(r.acor)], nm = [r.home, r.away];
  w.append(FS.el('div', 'q', `📡 Şu an maç nasıl gidiyor? (${r.clock || m + "'"})`));
  // 1) Şu an kim kazanır?
  const kz = FS.el('div', 'kz');
  kz.append(FS.el('div', 'q', '🏆 Şu an kim kazanır?'));
  if (r.lpH != null) {
    const bar = FS.el('div', 'bar');
    [[r.home + ' kazanır', r.lpH, r.pH, 'h'], ['Beraberlik', r.lpD, r.pD, 'd'], [r.away + ' kazanır', r.lpA, r.pA, 'a']].forEach(([l, v, v0, c]) => {
      const sg = FS.el('div', 'sg ' + c); sg.style.flexGrow = String(Math.max(v, 14));
      sg.append(FS.el('b', '', '%' + v), FS.el('span', '', l));
      if (v0 != null) sg.append(FS.el('small', '', `${v > v0 ? '▲' : v < v0 ? '▼' : '='} maç önce %${v0}`));
      bar.append(sg);
    });
    kz.append(bar);
    const mx = Math.max(r.lpH, r.lpD, r.lpA), who = mx === r.lpH ? r.home : mx === r.lpA ? r.away : null;
    kz.append(FS.el('p', 'an', who ? (mx >= 75 ? `${who} kazanmaya çok yakın.` : mx >= 55 ? `${who} kazanmaya daha yakın.` : `${who} biraz önde ama maç açık.`) : 'Şu an en olası sonuç beraberlik.'));
  } else kz.append(FS.el('p', 'an', 'Bahis oranları şu an kapalı (gol, tehlikeli atak ya da VAR anında kısa süre kapanır). Birazdan tekrar görünür.'));
  w.append(kz);
  const ls = FS.el('div', 'ls');
  const q = (ico, soru, cevap, alt, pct) => {
    const it = FS.el('div', 'it'); it.append(FS.el('span', 'i', ico));
    const t = FS.el('div', 't'); t.append(FS.el('span', 'q', soru), FS.el('b', '', cevap)); if (alt) t.append(FS.el('small', '', alt)); it.append(t);
    if (pct != null) { const mm = FS.el('span', 'm'); const f = FS.el('i'); f.style.width = Math.min(100, pct) + '%'; mm.append(f, FS.el('em', '', '%' + pct)); it.append(mm); }
    ls.append(it);
  };
  if (n(r.hrc) !== n(r.arc)) { const e = n(r.hrc) > n(r.arc) ? 0 : 1; q('🟥', 'Kırmızı kart var', `${nm[e]} bir kişi eksik oynuyor`, `${nm[1 - e]} sayıca üstün; gol ihtimali onun lehine.`); }
  // 2) Oyunu kim yönetiyor?
  const dom = sh[0] - sh[1] + 2 * (sot[0] - sot[1]) + 0.5 * (cor[0] - cor[1]);
  const istat = `Şut ${sh[0]}-${sh[1]} · isabetli ${sot[0]}-${sot[1]} · korner ${cor[0]}-${cor[1]}${FS.has(r.hpos) ? ` · topla oynama %${Math.round(+r.hpos)}-%${Math.round(+r.apos)}` : ''}`;
  if (m < 12) q('💪', 'Oyunu kim yönetiyor?', 'Henüz erken; birkaç dakika sonra belli olur', istat);
  else if (Math.abs(dom) >= 5) { const wi = dom > 0 ? 0 : 1, lead = hg > ag ? 0 : ag > hg ? 1 : -1; q('💪', 'Oyunu kim yönetiyor?', `${nm[wi]} daha baskılı`, (lead === 1 - wi ? 'Geride ama daha çok pozisyona giriyor; gol yakın olabilir. ' : lead === -1 ? 'Golü bulan taraf o olabilir. ' : 'Önde ve oyunu da kontrol ediyor. ') + istat); }
  else q('⚖️', 'Oyunu kim yönetiyor?', 'Oyun dengeli, iki takım da benzer', istat);
  // 3) Başka gol gelir mi?
  const shT = sh[0] + sh[1], sotT = sot[0] + sot[1], pShots = (shT / m) * 90;
  let gc = 'Olabilir: tempo normal';
  if (m >= 15 && pShots >= 26 && sotT >= m / 12) gc = 'Büyük ihtimalle evet: maç çok hareketli';
  else if (m >= 30 && sotT <= 1) gc = 'Pek sanmıyoruz: net pozisyon çok az';
  else if (m < 12) gc = 'Henüz erken';
  const ln = +r.lline, need = ln > 0 ? Math.floor(ln) + 1 : null;
  q('⚽', 'Başka gol gelir mi?', gc, r.lpO != null && need ? `Maçta toplam ${need} veya daha fazla gol olma ihtimali %${r.lpO} (şu an ${g} gol)` : `Şu an ${g} gol; bu gidişle maç ~${D(FS.r1(gidis(g, r.xgT)))} golle biter`, r.lpO != null && need ? r.lpO : null);
  // 4) Korner ve kart
  const c = cor[0] + cor[1], cp = Math.round(gidis(c, r.xcT));
  q('🚩', 'Kaç korner olur?', `Şu an ${c}, maç sonunda yaklaşık ${cp} korner`, c >= 10 ? '10+ korner zaten oldu ✓' : cp >= 11 ? '10+ korner büyük ihtimalle olur' : cp <= 8 ? '10+ korner pek olası değil' : '10+ korner yarı yarıya');
  const k = n(r.hyc) + n(r.ayc) + n(r.hrc) + n(r.arc), kp = Math.round(gidis(k, r.xkT));
  q('🟨', 'Kaç kart çıkar?', `Şu an ${k}, maç sonunda yaklaşık ${kp} kart`, k >= 5 ? '5+ kart zaten oldu ✓' : kp >= 5 ? 'Sert bir maç; 5+ kart muhtemel' : kp <= 3 ? 'Sakin bir maç; kart az çıkıyor' : 'Normal sertlikte bir maç');
  w.append(ls);
  // 5) Maç öncesi tahminler tutuyor mu?
  const ck = FS.el('div', 'ck');
  ck.append(FS.el('div', 'q', '🔮 Maç öncesi tahminler şu an tutuyor mu?'));
  const row = (t, ok, note) => { const d = FS.el('div', 'cr ' + (ok ? 'ok' : 'no')); d.append(FS.el('span', 'mk', ok ? '✓' : '✗'), FS.el('span', 't', t), FS.el('small', '', note || (ok ? 'tutuyor' : 'tutmuyor'))); ck.append(d); };
  const t = FS.tahmin(r), cur = hg > ag ? '1' : hg < ag ? '2' : 'X';
  row(`${t.k === 'X' ? 'Beraberlik' : FS.tahminAd(r, t.k)}${t.p != null ? ` (%${t.p})` : ''}`, t.k === cur);
  const po = r.pO25 ?? r.o25;
  if (po != null) { const up = po >= 50; row(up ? '3 veya daha fazla gol olur' : 'En fazla 2 gol olur', up ? g > 2 : g <= 2, up ? (g > 2 ? 'oldu' : `${3 - g} gol daha lazım`) : g > 2 ? 'tutmadı' : 'şimdilik tutuyor'); }
  if (r.btts != null) { const up = r.btts >= 55, both = hg > 0 && ag > 0; row(up ? 'İki takım da gol atar' : 'Bir takım gol atamaz', up ? both : !both, up && both ? 'oldu' : null); }
  w.append(ck);
  w.append(FS.el('p', 'fs-note sm', 'Canlı istatistik ve bahis oranlarından otomatik çıkarılır; kesin sonuç değildir.'));
  return w;
};

// Ligler bölümü: sade özetler (soru-cevap)
FS.qList = () => {
  const ls = FS.el('div', 'ls');
  ls.q = (ico, soru, cevap, alt) => { const it = FS.el('div', 'it'); it.append(FS.el('span', 'i', ico)); const t = FS.el('div', 't'); t.append(FS.el('span', 'q', soru), FS.el('b', '', cevap)); if (alt) t.append(FS.el('small', '', alt)); it.append(t); ls.append(it); return it; };
  return ls;
};
FS.formSoz = (f) => { const c = (x) => (f.match(new RegExp(x, 'g')) || []).length; const g = c('G'), b = c('B'), m = c('M'); return [g && g + ' galibiyet', b && b + ' beraberlik', m && m + ' mağlubiyet'].filter(Boolean).join(', ') || '—'; };
FS.formPuan = (f) => [...String(f || '')].reduce((a, x) => a + (x === 'G' ? 3 : x === 'B' ? 1 : 0), 0);
dash.draw('lig-durum', (box) => {
  box.replaceChildren();
  const d = dash.data('standings');
  if (d.status !== 'ok' || d.data.length < 4) return;
  const S = d.data, N = S.length, w = FS.el('div', 'fs-tah'), ls = FS.qList();
  const L = FS.LEAGUES.find(([n]) => n === FS.league()) || [FS.league(), '⚽', FS.league()];
  w.append(FS.el('div', 'q', `📋 ${L[1]} ${L[2]}: ligde durum ne?`));
  const a = S[0], b = S[1], gap = a.pts - b.pts;
  ls.q('🥇', 'Kim lider?', `${a.team}, ${a.pts} puanla`, gap === 0 ? `${b.team} da ${b.pts} puanla aynı puanda; averajla geride.` : `En yakın takipçisi ${b.team}, ${gap} puan geride.${gap <= 3 ? ' Yarış çok sıkı.' : gap >= 8 ? ' Lider rahat görünüyor.' : ''}`);
  const fm = [...S].sort((x, y) => FS.formPuan(y.form) - FS.formPuan(x.form) || y.gd - x.gd)[0];
  ls.q('🔥', 'En formda takım hangisi?', fm.team, `Son 5 maçta ${FS.formSoz(fm.form)} (${FS.formPuan(fm.form)} puan).`);
  const ga = [...S].sort((x, y) => y.gf - x.gf)[0], df = [...S].sort((x, y) => x.ga - y.ga)[0];
  ls.q('⚽', 'En çok gol atan ve en az gol yiyen?', `${ga.team} ${ga.gf} gol attı · ${df.team} yalnızca ${df.ga} gol yedi`, '');
  const nz = { 'Bundesliga (Avusturya)': 1, 'Superliga (Danimarka)': 2, 'MLS (ABD)': 0 }[FS.league()] ?? 3;
  const z = nz ? S.slice(-nz) : [], safe = S[N - nz - 1], son = ['', 'sonuncu', 'son ikinin en iyisi', 'son üçün en iyisi', 'son dördün en iyisi'][nz] || 'düşme hattının en iyisi';
  if (nz) ls.q('⚠️', 'Düşme hattında kimler var?', z.map((r) => r.team).join(', '), safe ? `Kurtuluş sırasındaki ${safe.team} ${safe.pts} puanda; ${son} ${z[0].team} ${safe.pts - z[0].pts} puan geride. (Ligin kurallarına göre düşen sayısı değişebilir.)` : '');
  w.append(ls);
  box.append(w);
});
dash.draw('takim-durum', (box) => {
  box.replaceChildren();
  const d = dash.data('team'), st = dash.data('standings'), lo = dash.data('ligort');
  if (d.status !== 'ok' || !d.data[0] || st.status !== 'ok') return;
  const t = d.data[0], S = st.data, N = S.length, A = lo.status === 'ok' && lo.data[0] ? lo.data[0] : null, w = FS.el('div', 'fs-tah'), ls = FS.qList(), D = FS.dec;
  const lead = S[0], up = S[t.rank - 2], dn = S[t.rank];
  let alt = t.rank === 1 ? (S[1] ? `${S[1].team} ${t.pts - S[1].pts} puan geride.` : '') : `Lider ${lead.team} ile arası ${lead.pts - t.pts} puan.`;
  if (up && t.rank > 1) alt += ` Bir üstündeki ${up.team} ${up.pts - t.pts} puan önde.`;
  if (dn && t.rank > 1) alt += ` Bir altındaki ${dn.team} ${t.pts - dn.pts} puan geride.`;
  ls.q('📊', 'Ligde kaçıncı?', `${N} takım içinde ${t.rank}. sırada, ${t.pts} puan`, alt);
  const fp = FS.formPuan(t.form);
  ls.q('🔥', 'Son maçlarda formu nasıl?', fp >= 12 ? 'Çok iyi gidiyor' : fp >= 9 ? 'İyi gidiyor' : fp >= 5 ? 'İnişli çıkışlı' : 'Kötü gidiyor', `Son 5 maç: ${FS.formSoz(t.form)}.`);
  if (A) {
    const ofs = t.gfpg - A.gfpg, dfs = t.gapg - A.gapg;
    ls.q('⚽', 'Gol atabiliyor mu?', ofs >= 0.3 ? 'Evet, ligin üstünde gol atıyor' : ofs <= -0.3 ? 'Gol atmakta zorlanıyor' : 'Lig ortalaması kadar gol atıyor', `Maç başı ${D(t.gfpg)} gol (lig ortalaması ${D(A.gfpg)}) · maç başı ${D(t.shpg)} şut, ${D(t.sotpg)} isabetli.`);
    ls.q('🧱', 'Savunması nasıl?', dfs <= -0.3 ? 'Sağlam, az gol yiyor' : dfs >= 0.3 ? 'Zayıf, çok gol yiyor' : 'Ortalama', `Maç başı ${D(t.gapg)} gol yiyor (lig ortalaması ${D(A.gapg)}).`);
  }
  ls.q('📈', 'Sezon toplamı', `${t.w} galibiyet, ${t.d} beraberlik, ${t.l} mağlubiyet`, `${t.p} maçta ${t.gf} gol attı, ${t.ga} gol yedi · kazanma oranı %${t.winpct}.`);
  if (t.next) ls.q('📅', 'Sıradaki maçı', `${t.next} ile, ${t.nextVenue === 'iç saha' ? 'kendi sahasında' : 'deplasmanda'}`, t.nextRank ? `Rakip ligde ${t.nextRank}. sırada.` : '');
  const g = (dash.data('golcu').data || []).filter((x) => x.league === FS.league() && x.team === t.team);
  const gk = g.filter((x) => x.kind === 'g')[0], as = g.filter((x) => x.kind === 'a')[0];
  if (gk || as) ls.q('👟', 'En skorer oyuncusu', gk ? `${gk.player}, ${gk.value} gol` : `${as.player}, ${as.value} asist`, [gk && `Ligin gol krallığında ${gk.rank}. sırada.`, as && `${as.player} ${as.value} asistle asist sıralamasında ${as.rank}.`].filter(Boolean).join(' '));
  w.append(ls);
  box.append(w);
});
dash.draw('kars-ozet', (box) => {
  box.replaceChildren();
  const d = dash.data('ikili');
  if (d.status !== 'ok' || !d.data.length) return;
  const R = d.data, a = R[0].aTeam, b = R[0].bTeam, D = FS.dec;
  const better = (r) => (r.metric === 'gapg' ? (r.a < r.b ? 'a' : r.a > r.b ? 'b' : '') : r.a > r.b ? 'a' : r.a < r.b ? 'b' : '');
  const na = R.filter((r) => better(r) === 'a').length, nb = R.filter((r) => better(r) === 'b').length;
  const w = FS.el('div', 'fs-tah'), ls = FS.qList();
  const kz = FS.el('div', 'kz');
  kz.append(FS.el('div', 'q', '⚖️ Kim daha iyi?'), FS.el('p', 'an', na === nb ? 'İki takım bu sezon birbirine çok yakın.' : `${na > nb ? a : b} daha iyi: ${R.length} ölçütün ${Math.max(na, nb)} tanesinde önde.`));
  w.append(kz);
  const lbl = { ppg: ['🏆', 'Maç başı puan'], gfpg: ['⚽', 'Maç başı attığı gol'], gapg: ['🧱', 'Maç başı yediği gol (az olan iyi)'], shpg: ['🎯', 'Maç başı şut'], sotpg: ['🥅', 'Maç başı isabetli şut'], corpg: ['🚩', 'Maç başı korner'] };
  R.forEach((r) => { const bt = better(r), L = lbl[r.metric] || ['•', r.label]; ls.q(L[0], L[1], bt ? `${bt === 'a' ? a : b} önde` : 'Eşit', `${a} ${D(r.a)} · ${b} ${D(r.b)}`); });
  w.append(ls);
  box.append(w);
});

// Oyuncu sayfası: ESPN oyuncu özeti (sezon toplamları) + bu sezonki lig maçları (maç maç gol, asist, şut, kart)
FS.oyD = {};
FS.oyAc = (id) => { if (!id) return; dash.setParams({ oyuncu: String(id) }); FS.oyFetch(String(id)); FS.athFetch(String(id)); FS.go('oyuncu'); };
FS.oyFetch = (id) => {
  if (!id || (FS.oyD[id] && (FS.oyD[id].ok || FS.oyD[id].busy))) return;
  FS.oyD[id] = { busy: true };
  const B = 'https://site.web.api.espn.com/apis/common/v3/sports/soccer/athletes/' + id;
  const J = (u) => fetch(u).then((x) => (x.ok ? x.json() : Promise.reject(x.status)));
  J(B).then((o) => {
    const a = o.athlete || {}, st = {};
    ((a.statsSummary || {}).statistics || []).forEach((x) => { st[x.name] = x.displayValue; });
    const ss = String(st['starts-subIns'] || '').match(/(\d+)\s*\((\d+)\)/) || [];
    const slug = (o.league || {}).slug || '', yr = (o.season || {}).year || '';
    const D = { ok: true, name: a.displayName, pos: (a.position || {}).displayName || '', team: (a.team || {}).displayName || '', tid: (a.team || {}).id || '', no: a.jersey || '', age: a.age, flag: (a.flag || {}).href || '', cit: a.citizenship || '',
      lgName: ((o.season || {}).displayName || (a.statsSummary || {}).displayName || '').replace(/ Stats$/, ''), starts: +ss[1] || 0, subs: +ss[2] || 0, g: +st.totalGoals || 0, a: +st.goalAssists || 0, sh: +st.totalShots || 0, games: [] };
    FS.oyD[id] = D;
    if (!slug || !yr) return;
    return J(`${B}/gamelog?season=${yr}&league=${slug}`).then((g) => {
      const lab = g.names || [], ix = (n) => lab.indexOf(n), ev = g.events || {}, rows = [];
      (g.seasonTypes || []).forEach((t) => (t.categories || []).forEach((c) => (c.events || []).forEach((e) => {
        const m = ev[e.eventId]; if (!m) return;
        const v = (n) => +(e.stats || [])[ix(n)] || 0;
        rows.push({ eid: e.eventId, date: (m.gameDate || '').slice(0, 10), at: m.atVs === '@', opp: (m.opponent || {}).displayName || '', score: m.score || '', res: m.gameResult || '', g: v('totalGoals'), a: v('goalAssists'), sh: v('totalShots'), sog: v('shotsOnTarget'), yc: v('yellowCards'), rc: v('redCards'), fc: v('foulsCommitted') });
      })));
      const seen = new Set();
      D.games = rows.filter((r) => !seen.has(r.eid) && seen.add(r.eid)).sort((x, y) => (x.date < y.date ? 1 : -1));
    }).catch(() => {});
  }).catch(() => { FS.oyD[id] = { ok: false }; }).finally(() => { if (FS.view === 'oyuncu') dash.draw('oyuncu-sayfa'); });
};
dash.draw('oyuncu-sayfa', (box) => {
  box.replaceChildren();
  const id = dash.params().oyuncu;
  if (!id) { box.append(FS.el('p', 'fs-note', 'Bir oyuncu seçmek için üstteki arama kutusuna adını yaz, ya da bir maçın Kadrolar sekmesinde oyuncuya tıkla.')); return; }
  if (!FS.oyD[id]) { FS.oyFetch(id); FS.athFetch(id); }
  const D = FS.oyD[id] || {}, I = FS.ath[id] || {};
  if (!D.ok) { box.append(FS.el('p', 'fs-note', D.ok === false ? 'Oyuncu bilgisi alınamadı. İnternet bağlantını kontrol edip sayfayı yenile.' : 'Oyuncu bilgisi yükleniyor…')); return; }
  const hd = FS.el('div', 'fs-oyhd');
  const nm = FS.el('div', 'nm');
  nm.append(FS.el('b', '', D.name), FS.el('span', '', [D.team, D.pos ? ({ Forward: 'Forvet', Midfielder: 'Orta saha', Defender: 'Defans', Goalkeeper: 'Kaleci' })[D.pos] || D.pos : '', D.no ? '#' + D.no : ''].filter(Boolean).join(' · ')));
  if (D.tid) { const lg = FS.el('span', 'fs-badge logo'); lg.style.background = '#fff'; const im = new Image(); im.alt = ''; im.referrerPolicy = 'no-referrer'; im.src = `https://a.espncdn.com/combiner/i?img=/i/teamlogos/soccer/500/${D.tid}.png&w=96&h=96`; im.onerror = () => { lg.replaceWith(FS.badgeEl(D.team)); }; lg.append(im); hd.append(lg, nm); } else hd.append(FS.badgeEl(D.team), nm);
  box.append(hd);
  const G = D.games, n = D.starts + D.subs || G.length, w = FS.el('div', 'fs-tah'), ls = FS.qList();
  w.append(FS.el('div', 'q', `📈 ${D.lgName || 'Bu sezon'}`));
  if (n) {
    ls.q('📋', 'Bu sezon ne kadar oynadı?', `${n} maç${D.subs ? ` (${D.starts} ilk 11, ${D.subs} yedekten)` : ''}`, '');
    ls.q('⚽', 'Gol ve asist?', `${D.g} gol, ${D.a} asist`, D.g + D.a ? `Her ${(n / (D.g + D.a)).toFixed(1).replace('.', ',')} maçta bir gole katkı.${D.sh ? ` ${D.sh} şut çekti.` : ''}` : 'Bu sezon henüz gole katkısı yok.');
    const s5 = G.slice(0, 5), k5 = s5.reduce((x, r) => x + r.g + r.a, 0);
    if (s5.length >= 3) ls.q('🔥', 'Formda mı?', k5 >= 4 ? 'Çok formda' : k5 >= 2 ? 'İyi gidiyor' : k5 === 1 ? 'Orta' : 'Son maçlarda skora katkı yok', `Son ${s5.length} maçta ${s5.reduce((x, r) => x + r.g, 0)} gol, ${s5.reduce((x, r) => x + r.a, 0)} asist.`);
    const yc = G.reduce((x, r) => x + r.yc, 0), rc = G.reduce((x, r) => x + r.rc, 0);
    if (G.length) ls.q('🟨', 'Kart durumu?', yc + rc ? `${yc} sarı${rc ? `, ${rc} kırmızı` : ''} kart` : 'Hiç kart görmedi', yc >= 4 ? 'Sarı kart sınırına yakın olabilir; bir sarı daha ceza getirebilir.' : '');
  } else ls.q('📋', 'Bu sezon ne kadar oynadı?', 'Bu ligde henüz maçı yok', 'Sakat, cezalı ya da kadro dışı olabilir.');
  w.append(ls); box.append(w);
  if (G.length) {
    const tw = FS.el('div', 'fs-tablewrap'), t = FS.el('table', 'fs-table fs-oytab'), th = FS.el('thead'), hr = FS.el('tr');
    ['Tarih', 'Rakip', 'Skor', 'Gol', 'Asist', 'Şut', 'Kart'].forEach((h) => hr.append(FS.el('th', '', h)));
    th.append(hr); t.append(th);
    const tb = FS.el('tbody');
    G.slice(0, 15).forEach((r) => {
      const tr = FS.el('tr', r.g + r.a ? 'kat' : '');
      const sc = FS.el('td', 'sc'); sc.append(FS.el('span', 'rs ' + r.res, { W: 'G', D: 'B', L: 'M' }[r.res] || '·'), document.createTextNode(' ' + r.score));
      tr.append(FS.el('td', '', r.date.slice(8) + '.' + r.date.slice(5, 7)), FS.el('td', 'op', (r.at ? '@ ' : 'vs ') + r.opp), sc, FS.el('td', 'n', r.g ? '⚽'.repeat(Math.min(r.g, 3)) + (r.g > 3 ? r.g : '') : '–'), FS.el('td', 'n', r.a || '–'), FS.el('td', 'n', r.sh ? `${r.sh} (${r.sog})` : '–'), FS.el('td', 'n', (r.yc ? '🟨' : '') + (r.rc ? '🟥' : '') || '–'));
      tb.append(tr);
    });
    t.append(tb); tw.append(t);
    box.append(FS.el('h3', 'fs-kh', 'Son maçları'), tw, FS.el('p', 'fs-note sm', 'G = galibiyet, B = beraberlik, M = mağlubiyet (takımı açısından). Şut sütununda parantez içi isabetli şut. "@" deplasman demek.'));
  }
  if (I.ok) {
    const g = FS.el('div', 'fs-oyinfo'), c = (k, v) => { const d = FS.el('div', 'c'); d.append(FS.el('span', 'k', k), FS.el('b', '', v || '—')); return d; };
    g.append(c('Yaş', I.age ? String(I.age) : D.age ? String(D.age) : ''), c('Boy', I.cm ? I.cm + ' cm' : ''), c('Kilo', I.kg ? I.kg + ' kg' : ''), c('Doğum yeri', I.bp), c('Uyruk', I.cit || D.cit));
    box.append(FS.el('h3', 'fs-kh', 'Kimlik'), g);
    if (I.kar && I.kar.length) { const ol = FS.el('div', 'fs-oykar'); I.kar.forEach((q2) => { const li = FS.el('span', 'k' + (q2.loan ? ' loan' : '')); li.append(FS.el('b', '', q2.t), FS.el('small', '', [q2.y, q2.loan ? 'kiralık' : '', q2.fee].filter(Boolean).join(' · '))); ol.append(li); }); box.append(FS.el('h3', 'fs-kh', 'Oynadığı kulüpler'), ol); }
  }
});

// Maç özelinde "bizim favorimiz": kazanan, gol, korner, kart için en olası tahmin ve aralarından en güçlüsü
FS.poisAlt = (lam, k) => { let t = 0, p = Math.exp(-lam); for (let i = 0; i <= k; i++) { t += p; p *= lam / (i + 1); } return t; }; // P(X <= k)
FS.favoriSec = (r) => {
  const has = (v) => v != null && v !== '' && isFinite(+v) && +v > 0, P = (x) => Math.round(x * 100), out = [];
  // Bir kategoride: %85'i geçmeyen en yüksek olasılık (aşırı kolay tahminleri ele), en az %55
  const best = (cat, ico, opts) => { const ok = opts.filter((o) => o.p != null && o.p <= 85 && o.p >= 55).sort((x, y) => y.p - x.p); if (ok.length) out.push({ cat, ico, ...ok[0] }); };
  if (r.pH != null) {
    const o = [{ t: `${r.home} kazanır`, team: r.home, p: r.pH, chk: (m) => m.hg > m.ag }, { t: `${r.away} kazanır`, team: r.away, p: r.pA, chk: (m) => m.ag > m.hg }];
    if (Math.max(r.pH, r.pA) < 55) o.push({ t: `${r.home} kaybetmez (kazanır ya da berabere)`, team: r.home, p: r.pH + r.pD, chk: (m) => m.hg >= m.ag }, { t: `${r.away} kaybetmez (kazanır ya da berabere)`, team: r.away, p: r.pA + r.pD, chk: (m) => m.ag >= m.hg });
    best('Maçın sonucu', '🏆', o);
  }
  if (has(r.xgT)) {
    const lam = +r.xgT, o3 = r.pO25 ?? r.o25, ov25 = o3 != null ? o3 : P(1 - FS.poisAlt(lam, 2));
    const G = (m) => m.hg + m.ag;
    const o = [{ t: 'En az 2 gol olur', p: P(1 - FS.poisAlt(lam, 1)), chk: (m) => G(m) >= 2 }, { t: 'En az 3 gol olur', p: ov25, chk: (m) => G(m) >= 3 }, { t: 'En fazla 2 gol olur', p: 100 - ov25, chk: (m) => G(m) <= 2 }, { t: 'En fazla 3 gol olur', p: P(FS.poisAlt(lam, 3)), chk: (m) => G(m) <= 3 }];
    if (r.btts != null) o.push({ t: 'İki takım da gol atar', p: Math.round(r.btts), chk: (m) => m.hg > 0 && m.ag > 0 }, { t: 'En az bir takım gol atamaz', p: 100 - Math.round(r.btts), chk: (m) => !(m.hg > 0 && m.ag > 0) });
    best('Goller', '⚽', o);
  }
  if (has(r.xcT)) {
    const lam = +r.xcT, o = [];
    for (const k of [9, 10, 11]) { // yaygın baraj: 8.5 / 9.5 / 10.5
      let up = 1 - FS.poisAlt(lam, k - 1); // k veya daha fazla
      if (k === 10 && r.c95 != null) up = (up + r.c95 / 100) / 2;
      o.push({ t: `En az ${k} korner olur`, p: P(up), chk: (m) => (m.c == null ? null : m.c >= k) }, { t: `En fazla ${k - 1} korner olur`, p: 100 - P(up), chk: (m) => (m.c == null ? null : m.c <= k - 1) });
    }
    best('Kornerler', '🚩', o);
  }
  if (has(r.xkT)) {
    const lam = +r.xkT, o = [];
    for (const k of [4, 5, 6]) { // yaygın baraj: 3.5 / 4.5 / 5.5
      let up = 1 - FS.poisAlt(lam, k - 1);
      if (k === 5 && r.k45 != null) up = (up + r.k45 / 100) / 2;
      o.push({ t: `En az ${k} kart çıkar`, p: P(up), chk: (m) => (m.k == null ? null : m.k >= k) }, { t: `En fazla ${k - 1} kart çıkar`, p: 100 - P(up), chk: (m) => (m.k == null ? null : m.k <= k - 1) });
    }
    best('Kartlar', '🟨', o);
  }
  return out.sort((x, y) => y.p - x.p);
};
FS.favoriBox = (r) => {
  const L = FS.favoriSec(r);
  if (!L.length) return null;
  const w = FS.el('div', 'fs-fav1'), top = L[0];
  w.append(FS.el('div', 'q', '⭐ Bu maçta bizim favorimiz'));
  const hero = FS.el('div', 'hero');
  const ico = (x) => (x.team ? FS.badgeEl(x.team) : FS.el('span', 'i', x.ico));
  hero.append(ico(top), FS.el('b', '', top.t), FS.el('span', 'pc', '%' + top.p));
  // Biten maçta: tuttu mu?
  const has = (v) => v !== '' && v != null && isFinite(+v), bitti = r.state === 'post' && has(r.hg);
  const res = bitti ? { hg: +r.hg, ag: +r.ag, c: has(r.hcor) && has(r.acor) ? +r.hcor + +r.acor : null, k: has(r.hyc) && has(r.ayc) ? +r.hyc + +r.ayc + (+r.hrc || 0) + (+r.arc || 0) : null } : null;
  const tik = (x) => { if (!res || !x.chk) return null; const ok = x.chk(res); return ok == null ? null : FS.el('span', 'tk ' + (ok ? 'ok' : 'no'), ok ? '✓ Tuttu' : '✗ Tutmadı'); };
  const t0 = tik(top); if (t0) hero.append(t0);
  const S = FS.fkStat();
  w.append(hero, FS.el('p', 'an', `Bu maç için baktığımız tahminler arasında tutma ihtimali en yüksek olanı bu (${top.cat.toLowerCase()}).` + (S.n ? ` Bu sezon "bizim favorimiz" ${S.n} maçın ${S.ok} tanesinde tuttu (%${S.pc})${S.cat[top.cat] && S.cat[top.cat].n >= 10 ? `; ${top.cat.toLowerCase()} tahminlerinde %${S.cat[top.cat].pc}` : ''}.` : '')));
  if (L.length > 1) {
    w.append(FS.el('div', 'sh', 'Diğer konularda en olası olanlar'));
    L.slice(1).forEach((x) => {
      const it = FS.el('div', 'it');
      const t = FS.el('div', 't'); t.append(FS.el('small', '', x.cat), FS.el('b', '', x.t));
      const m = FS.el('span', 'm'); const f = FS.el('i'); f.style.width = x.p + '%'; m.append(f, FS.el('em', '', '%' + x.p));
      it.append(ico(x), t, m); const tk = tik(x); if (tk) it.append(tk); w.append(it);
    });
  }
  const yok = ['Maçın sonucu', 'Goller', 'Kornerler', 'Kartlar'].filter((c) => !L.some((x) => x.cat === c));
  w.append(FS.el('p', 'fs-note sm', (yok.length ? `${yok.join(', ')}: net bir tahmin yok, iki taraf da yakın. ` : '') + 'Yüzdeler bahis oranlarından ve iki takımın bu sezonki maç ortalamalarından hesaplanır; kesin sonuç değildir.'));
  return w;
};

// "Bizim favorimiz" karnesi: özet sayılar (maç penceresi ve Tahminler sayfası)
FS.fkStat = () => {
  const d = dash.data('favkarne'), R = d.status === 'ok' ? d.data : [];
  if (FS._fkSrc === R) return FS._fk;
  const pc = (a, n) => (n ? Math.round((100 * a) / n) : null), S = { n: R.length, ok: R.filter((r) => r.ok).length, cat: {}, top: {}, band: {} };
  S.pc = pc(S.ok, S.n);
  R.forEach((r) => {
    const tc = S.top[r.cat] || (S.top[r.cat] = { n: 0, ok: 0 }); tc.n++; if (r.ok) tc.ok++;
    const b = r.p >= 75 ? '75+' : r.p >= 65 ? '65-74' : '55-64', bb = S.band[b] || (S.band[b] = { n: 0, ok: 0, p: 0 }); bb.n++; bb.p += r.p; if (r.ok) bb.ok++;
    String(r.cats || '').split('|').filter(Boolean).forEach((x) => { const [c, ok] = x.split('~'), o = S.cat[c] || (S.cat[c] = { n: 0, ok: 0 }); o.n++; if (ok === '1') o.ok++; });
  });
  [S.cat, S.top, S.band].forEach((g) => Object.values(g).forEach((o) => { o.pc = pc(o.ok, o.n); }));
  const wk = Date.now() - 7 * 864e5, W = R.filter((r) => Date.parse(r.date + 'T12:00:00Z') >= wk);
  S.wn = W.length; S.wok = W.filter((r) => r.ok).length; S.wpc = pc(S.wok, S.wn);
  FS._fkSrc = R; FS._fk = S;
  return S;
};
dash.draw('favkarne-view', (box) => {
  box.replaceChildren();
  const d = dash.data('favkarne'); if (d.status !== 'ok' || !d.data.length) return;
  const R = d.data, S = FS.fkStat(), w = FS.el('div', 'fs-fav1 fs-fk1');
  w.append(FS.el('div', 'q', '⭐ "Bizim favorimiz" tahminleri ne kadar tuttu?'));
  const hero = FS.el('div', 'hero');
  hero.append(FS.el('span', 'i', '🎯'), FS.el('b', '', `Bu sezon ${S.n} maçın ${S.ok} tanesinde tuttu`), FS.el('span', 'pc', '%' + S.pc));
  w.append(hero, FS.el('p', 'an', 'Her biten maç için, sanki maçtan önceymiş gibi yalnızca o güne kadarki verilerle "bizim favorimiz" seçildi ve sonuçla karşılaştırıldı.'));
  const ls = FS.qList();
  if (S.wn) ls.q('📅', 'Son 7 günde?', `${S.wn} maçın ${S.wok} tanesinde tuttu (%${S.wpc})`, S.wpc > S.pc + 3 ? 'Sezon ortalamasından iyi.' : S.wpc < S.pc - 3 ? 'Sezon ortalamasının biraz altında.' : 'Sezon ortalamasıyla aynı çizgide.');
  const CAT = [['Maçın sonucu', '🏆'], ['Goller', '⚽'], ['Kornerler', '🚩'], ['Kartlar', '🟨']].filter(([c]) => S.cat[c] && S.cat[c].n >= 10);
  if (CAT.length) ls.q('📊', 'Hangi konuda daha iyiyiz?', CAT.map(([c, i]) => `${i} %${S.cat[c].pc}`).join(' · '), CAT.map(([c]) => `${c}: ${S.cat[c].n} tahminin ${S.cat[c].ok} tanesi`).join(' · '));
  const B = [['75+', '%75 ve üstü'], ['65-74', '%65–74'], ['55-64', '%55–64']].filter(([k]) => S.band[k] && S.band[k].n >= 10);
  if (B.length) ls.q('🎚️', 'Söylediğimiz yüzdeler doğru mu?', B.map(([k]) => `ortalama %${Math.round(S.band[k].p / S.band[k].n)} dediklerimiz %${S.band[k].pc} tuttu`).join(' · '), 'Söylediğimiz yüzdeyle gerçekleşen oran birbirine yakınsa tahminler dürüst demektir.');
  const lw = FS.el('div', 'fs-tah'); lw.append(ls); w.append(lw);
  w.append(FS.el('div', 'sh', 'Son maçlardaki favorilerimiz'));
  const fmt = (x) => x.slice(8) + '.' + x.slice(5, 7);
  R.slice(0, 12).forEach((r) => {
    const it = FS.el('div', 'it r');
    const t = FS.el('div', 't'), sm = FS.el('small', ''), tm = FS.el('span', 'tm'); tm.append(FS.badgeEl(r.home), FS.badgeEl(r.away)); sm.append(tm, `${r.flag} ${fmt(r.date)} · ${r.home} ${r.score} ${r.away}${r.cat === 'Kornerler' && r.c != null ? ` · ${r.c} korner` : r.cat === 'Kartlar' && r.k != null ? ` · ${r.k} kart` : ''}`); t.append(sm, FS.el('b', '', `${r.pick} (%${r.p})`));
    it.append(FS.el('span', 'i', r.ok ? '✅' : '❌'), t); w.append(it);
  });
  box.append(w);
});

// Maçı 100 kez oynat (Poisson simülasyonu; gol beklentileri bahis oranlarına uydurulur)
FS.simLam = (r) => {
  const xT = +r.xgT || (+r.xgH || 0) + (+r.xgA || 0);
  if (!(r.pH > 0 && r.pA > 0)) return +r.xgH > 0 && +r.xgA > 0 ? [+r.xgH, +r.xgA] : null;
  const pmf = (l) => { const a = [Math.exp(-l)]; for (let i = 1; i < 11; i++) a.push((a[i - 1] * l) / i); return a; };
  const T = [r.pH / 100, r.pD / 100, r.pA / 100], P = {};
  for (let i = 6; i <= 80; i++) P[i] = pmf(i / 20);
  let best = null;
  for (let a = 6; a <= 80; a++) for (let b = 4; b <= 70; b++) {
    const A = P[a], B = P[b] || pmf(b / 20); let h = 0, d = 0;
    for (let i = 0; i < 11; i++) { d += A[i] * B[i]; for (let j = 0; j < i; j++) h += A[i] * B[j]; }
    const w = 1 - h - d, e = (h - T[0]) ** 2 + (d - T[1]) ** 2 + (w - T[2]) ** 2 + (xT > 0 ? 0.02 * ((a + b) / 20 - xT) ** 2 : 0);
    if (!best || e < best[0]) best = [e, a / 20, b / 20];
  }
  return [best[1], best[2]];
};
FS.simRun = (lh, la, seed, n = 100, X = {}) => {
  let s = seed >>> 0; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const pr = (l) => { if (!(l > 0)) return 0; const L = Math.exp(-l); let k = 0, p = rnd(); while (p > L) { k++; p *= rnd(); } return k; };
  const o = { n, h: 0, d: 0, a: 0, g: 0, o3: 0, kg: 0, g0: 0, ilkH: 0, ilkA: 0, sc: {}, c: null, k: null };
  const ek = (lh2, la2, esik) => lh2 > 0 && la2 > 0 ? { t: 0, h: 0, a: 0, e: 0, ust: 0, esik, dag: {} } : null;
  o.c = ek(X.ch, X.ca, 10); o.k = ek(X.kh, X.ka, 5);
  for (let i = 0; i < n; i++) {
    const x = pr(lh), y = pr(la); o.g += x + y;
    if (x > y) o.h++; else if (x === y) o.d++; else o.a++;
    if (x + y >= 3) o.o3++; if (x && y) o.kg++; if (!x && !y) o.g0++;
    if (x + y) { if (rnd() < x / (x + y)) o.ilkH++; else o.ilkA++; }
    const key = x + '-' + y; o.sc[key] = (o.sc[key] || 0) + 1;
    [[o.c, X.ch, X.ca], [o.k, X.kh, X.ka]].forEach(([q, a, b]) => {
      if (!q) return; const u = pr(a), v = pr(b), t = u + v; q.t += t;
      if (u > v) q.h++; else if (u < v) q.a++; else q.e++;
      if (t >= q.esik) q.ust++; q.dag[t] = (q.dag[t] || 0) + 1;
    });
  }
  return o;
};
FS.simBox = (r) => {
  const L = FS.simLam(r);
  if (!L) return null;
  const X = { ch: +r.xcH || 0, ca: +r.xcA || 0, kh: +r.xkH || 0, ka: +r.xkA || 0 };
  const w = FS.el('div', 'fs-sim'), body = FS.el('div', 'bd');
  const hd = FS.el('div', 'hd'); hd.append(FS.el('span', 'q', '🎲 Bu maçı 100 kez oynattık'));
  const btn = FS.el('button', 'tk', '🔁 Tekrar oynat'); btn.type = 'button'; hd.append(btn);
  let seed = 0; for (const c of r.home + '|' + r.away + '|' + (r.day || '')) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  let tur = 1;
  const bar = (vals) => {
    const b = FS.el('div', 'bar');
    vals.forEach(([l, v, c, tm]) => {
      const sg = FS.el('div', 'sg ' + c); sg.style.flexGrow = String(Math.max(v, 12));
      const tp = FS.el('span', 'tp'); if (tm) tp.append(FS.badgeEl(tm)); tp.append(FS.el('b', '', String(v)));
      sg.append(tp, FS.el('span', '', l)); b.append(sg);
    });
    return b;
  };
  const kim = (h, a, n, ne) => { const f = Math.abs(h - a); if (f < 5) return `İki takım da yaklaşık eşit (${h}'e ${a}).`; const t = h > a ? r.home : r.away; return `${t} ${Math.max(h, a)} maçta daha çok ${ne}` + (f >= 30 ? '; açık ara önde.' : f >= 10 ? '; önde.' : '; kıl payı önde.'); };
  const enCok = (dag) => Object.entries(dag).sort((p, q) => q[1] - p[1])[0];
  const show = (o) => {
    body.textContent = '';
    // Sonuç
    const s1 = FS.el('div', 'sec'); s1.append(FS.el('div', 'st', '🏆 Kim kazandı?'));
    s1.append(bar([[r.home, o.h, 'h', r.home], ['Berabere', o.d, 'd'], [r.away, o.a, 'a', r.away]]));
    const mx = Math.max(o.h, o.d, o.a), who = o.h === mx && o.h > o.a ? r.home : o.a === mx && o.a > o.h ? r.away : null, fark = Math.abs(o.h - o.a);
    s1.append(FS.el('p', 'an', who && o.d < mx ? `${who} 100 maçın ${who === r.home ? o.h : o.a} tanesini kazandı` + (fark >= 30 ? '. Açık ara önde.' : fark >= 10 ? '. Önde ama garanti değil.' : '. Kıl payı önde, maç çok dengeli.') : o.h === o.a ? `İki takım da ${o.h} kez kazandı; tam bir başa baş maç.` : `En çok çıkan sonuç beraberlik (${o.d} kez).`));
    body.append(s1);
    const grid = (items) => { const g = FS.el('div', 'sst'); items.forEach(([k, v]) => { const d = FS.el('div', 'sk'); d.append(FS.el('small', '', k), FS.el('b', '', v)); g.append(d); }); return g; };
    // Goller
    const top = Object.entries(o.sc).sort((p, q) => q[1] - p[1]).slice(0, 3);
    const s2 = FS.el('div', 'sec'); s2.append(FS.el('div', 'st', '⚽ Goller'));
    s2.append(grid([
      ['En çok çıkan skorlar', top.map(([k, v]) => `${k} (${v} kez)`).join(' · ')],
      ['Maç başına gol', FS.dec(o.g / o.n)],
      ['3 veya daha fazla gol', `${o.o3} maçta`],
      ['İki takım da gol attı', `${o.kg} maçta`],
      ['İlk golü atan', `${r.home} ${o.ilkH} · ${r.away} ${o.ilkA}` + (o.g0 ? ` · golsüz ${o.g0}` : '')],
    ]));
    body.append(s2);
    // Korner ve kart
    [[o.c, '🚩 Kornerler', 'korner kullandı', 'korner'], [o.k, '🟨 Kartlar', 'kart gördü', 'kart']].forEach(([q, ba, ne, ad]) => {
      if (!q) return;
      const s = FS.el('div', 'sec'); s.append(FS.el('div', 'st', ba));
      s.append(bar([[r.home, q.h, 'h', r.home], ['Eşit', q.e, 'd'], [r.away, q.a, 'a', r.away]]));
      s.append(FS.el('p', 'an', kim(q.h, q.a, o.n, ne)));
      const ec = enCok(q.dag);
      s.append(grid([
        ['Maç başına ' + ad, FS.dec(q.t / o.n)],
        [`${q.esik} veya daha fazla ${ad}`, `${q.ust} maçta`],
        ['En sık çıkan toplam', `${ec[0]} ${ad} (${ec[1]} kez)`],
      ]));
      body.append(s);
    });
    const yok = [!o.c && 'korner', !o.k && 'kart'].filter(Boolean);
    body.append(FS.el('p', 'fs-note sm', `${tur}. tur. Her oyunda goller, kornerler ve kartlar rastgele çekilir; ortalamalar bahis oranlarına ve iki takımın bu sezonki maçlarına göre ayarlı (gol: ${r.home} ${FS.dec(L[0])}, ${r.away} ${FS.dec(L[1])}).` + (yok.length ? ` Bu lig için ${yok.join(' ve ')} verisi yok.` : '') + ' Tekrar oynatınca sayılar biraz değişir.'));
  };
  btn.addEventListener('click', () => { tur++; show(FS.simRun(L[0], L[1], seed + tur * 7919, 100, X)); });
  show(FS.simRun(L[0], L[1], seed, 100, X));
  w.append(hd, body);
  return w;
};

// Bahis oranı biçimi: 1,45
FS.oran = (v) => (+v).toFixed(2).replace('.', ',');
FS.oranStr = (r) => (+r.oh > 1 && +r.od > 1 && +r.oa > 1 ? ` · oran ${FS.oran(r.oh)} / ${FS.oran(r.od)} / ${FS.oran(r.oa)}` : '');
