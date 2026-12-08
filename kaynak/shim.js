// Tek dosyalık kopya için küçük çalışma ortamı: veriler bu dosyanın içinde.
(function () {
  const csv = (id) => d3.csvParse(document.getElementById(id).textContent.trim());
  const KEY = 'futbol-panosu-kopya';
  const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch {} } };
  const base = { matches: csv('d-matches'), fixtures: csv('d-fixtures'), skorlar: csv('d-skorlar'), nba: document.getElementById('d-nba') ? csv('d-nba') : [], eksik: document.getElementById('d-eksik') ? csv('d-eksik') : [], haberler: document.getElementById('d-haberler') ? csv('d-haberler') : [] };
  ['golcu', 'h2h', 'takvim'].forEach((k) => { base[k] = document.getElementById('d-' + k) ? csv('d-' + k) : []; });
  let params = Object.assign({ league: 'Süper Lig (Türkiye)', team: '', mac: '', tablo: 'genel', rakip: '', ligmetrik: 'gpm', bugunsira: 'saat', gun: 't', gorunum: 'liste', maclig: '', favtur: 'kazan', hafta: '0', bgun: '0' }, store.get('params') || {}, { detay: (() => { try { return new URLSearchParams(location.search).get('mac') || ''; } catch { return ''; } })(), gun: 't', maclig: '' });
  const calcs = {}, draws = {}, onData = [];
  let cache = {};
  const favRows = () => { const f = store.get('fav'); return f ? [f] : []; };
  function get(id) {
    if (id in cache) return cache[id];
    if (id === 'favori') return (cache[id] = favRows());
    if (base[id]) return (cache[id] = base[id]);
    const c = calcs[id];
    if (!c) return (cache[id] = []);
    try { cache[id] = c.fn(...c.inputs.map(get)) || []; } catch (e) { console.error(id, e); cache[id] = { __err: e }; }
    return cache[id];
  }
  function runDraw(name) { const fn = draws[name]; if (!fn) return; document.querySelectorAll(`[data-draw="${name}"]`).forEach((el) => { try { fn(el); } catch (e) { console.error(name, e); } }); }
  // Yeniden çizerken sayfa bir an kısalıp kaydırma yukarı kaçmasın: yüksekliği tut, konumu geri koy
  function refresh() {
    const b = document.body, y = window.scrollY;
    if (b) b.style.minHeight = b.scrollHeight + 'px';
    cache = {}; Object.keys(draws).forEach(runDraw); onData.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
    if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
    requestAnimationFrame(() => { if (b) b.style.minHeight = ''; });
  }
  window.dash = {
    colors: ['#2563eb', '#ff7a1a', '#1f9d55', '#e23d45', '#7c4dff'],
    params: () => ({ ...params }),
    setParams(p) { Object.entries(p).forEach(([k, v]) => { params[k] = v == null ? '' : v; }); store.set('params', params); refresh(); },
    calc(name, def) { calcs[name] = def; },
    draw(name, fn) { if (fn) draws[name] = fn; else runDraw(name); },
    data(id) { const d = get(id); return d && d.__err ? { status: 'error', data: [] } : { status: 'ok', data: d }; },
    onData(fn) { onData.push(fn); },
  };
  window.claude = { use: async (k) => (k === 'user' ? { id: async () => 'me' } : k === 'db' ? { doc: () => ({ set: async (row) => { store.set('fav', row); refresh(); } }) } : null) };
  // Ağır listeler (eksik oyuncular, kalan fikstür, son karşılaşmalar) sayfa açıldıktan sonra ayrı dosyadan gelir
  const lazyLoad = () => {
    const L = [...document.querySelectorAll('script[data-src]')];
    if (!L.length) return;
    Promise.all(L.map((el) => fetch(el.dataset.src).then((r) => (r.ok ? r.text() : '')).then((t) => { if (t) base[el.id.slice(2)] = d3.csvParse(t.trim()); }).catch(() => {}))).then(refresh);
  };
  window.addEventListener('DOMContentLoaded', () => { refresh(); if (window.FSLIVE) window.FSLIVE.start(base, refresh, document.body.dataset.stamp || ''); setTimeout(lazyLoad, 0); });
  // Yalnızca genişlik değişince yeniden çiz (telefonda kaydırırken adres çubuğu yüksekliği değiştirir)
  let t, lastW = window.innerWidth; window.addEventListener('resize', () => { if (window.innerWidth === lastW) return; lastW = window.innerWidth; clearTimeout(t); t = setTimeout(refresh, 200); });
})();
