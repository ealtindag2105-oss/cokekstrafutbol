"""Brezilya Série A ve MLS: ESPN'in günlük skor servisinden bu sezonun (2026, takvim yılı) biten maçlarını
şut, isabetli şut, korner ve kartlarıyla alır, out/matches.csv dosyasının sonuna ekler.
football-data.co.uk bu liglerde şut/korner/kart vermediği için kaynak ESPN'dir; takım adları ESPN'deki gibidir.
MLS'te yalnızca normal sezon maçları puan durumuna girer (play-off maçları Maçlar bölümünde görünür).
Geçmiş günler kaynak klasöründeki amerika-cache.json'da saklanır; her çalışmada yalnızca son 4 gün yeniden okunur.
Kullanım: python3 -I amerika.py <out klasörü>   (build.py'den sonra, skorlar.py'den önce)"""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
import csv, json, os, subprocess, sys, time

OUT = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, 'amerika-cache.json')
LEAGUES = {
    'bra.1': ('Série A (Brezilya)', date(2026, 1, 1), -3),
    'usa.1': ('MLS (ABD)', date(2026, 2, 1), -5),
    'aut.1': ('Bundesliga (Avusturya)', date(2026, 7, 1), 1),
    'den.1': ('Superliga (Danimarka)', date(2026, 7, 1), 1),
    'ksa.1': ('Saudi Pro League (Suudi Arabistan)', date(2026, 8, 1), 3),
}


def get(url):
    for i in range(4):
        if i:
            time.sleep(3 * i)
        try:
            b = subprocess.run(['curl', '-sfL', '--compressed', '--max-time', '30', url], check=True, capture_output=True).stdout
            return json.loads(b)
        except Exception:
            pass
    return None


def stat(t, name):
    for s in t.get('statistics', []):
        if s.get('name') == name:
            try:
                return str(int(float(s.get('displayValue') or 0)))
            except ValueError:
                return ''
    return ''


def rows_of(j, slug):
    name, _, tz = LEAGUES[slug]
    out = []
    for e in (j or {}).get('events', []):
        st = e.get('status', {}).get('type', {})
        if st.get('state') != 'post' or not st.get('completed') or 'POSTPONED' in st.get('name', '') or 'CANCELED' in st.get('name', ''):
            continue
        if slug == 'usa.1' and e.get('season', {}).get('slug') != 'regular-season':
            continue
        c = e['competitions'][0]
        h = next((t for t in c['competitors'] if t.get('homeAway') == 'home'), None)
        a = next((t for t in c['competitors'] if t.get('homeAway') == 'away'), None)
        if not h or not a or h.get('score') in (None, '') or a.get('score') in (None, ''):
            continue
        if 'All-Star' in h['team'].get('displayName', '') + a['team'].get('displayName', ''):
            continue
        cards = {h['team']['id']: [0, 0], a['team']['id']: [0, 0]}
        for d in c.get('details', []):
            k = (d.get('type') or {}).get('text', '')
            tid = (d.get('team') or {}).get('id')
            if tid in cards and k in ('Yellow Card', 'Red Card'):
                cards[tid][0 if k == 'Yellow Card' else 1] += 1
        ko = datetime.strptime(e['date'], '%Y-%m-%dT%H:%MZ').replace(tzinfo=timezone.utc) + timedelta(hours=tz)
        hy, hr = cards[h['team']['id']]
        ay, ar = cards[a['team']['id']]
        out.append([name, ko.date().isoformat(), h['team']['displayName'], a['team']['displayName'], h['score'], a['score'],
                    stat(h, 'totalShots'), stat(a, 'totalShots'), stat(h, 'shotsOnTarget'), stat(a, 'shotsOnTarget'),
                    stat(h, 'wonCorners'), stat(a, 'wonCorners'), hy, ay, hr, ar])
    return out


try:
    cache = json.load(open(CACHE))
except Exception:
    cache = {}
today = datetime.now(timezone.utc).date()
jobs = []
for slug, (_, start, _) in LEAGUES.items():
    cache.setdefault(slug, {})
    d = start
    while d <= today + timedelta(days=1):
        k = d.strftime('%Y%m%d')
        if k not in cache[slug] or (today - d).days <= 4:
            jobs.append((slug, k))
        d += timedelta(days=1)


def fetch(job):
    slug, k = job
    j = get(f'https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}/scoreboard?dates={k}')
    return slug, k, (None if j is None else rows_of(j, slug))


with ThreadPoolExecutor(4) as ex:
    for slug, k, rows in ex.map(fetch, jobs):
        if rows is not None:
            cache[slug][k] = rows
json.dump(cache, open(CACHE, 'w'), ensure_ascii=False)

path = os.path.join(OUT, 'matches.csv')
seen, n = set(), {}
with open(path, 'a', newline='', encoding='utf-8') as f:
    w = csv.writer(f)
    for slug in LEAGUES:
        for k in sorted(cache[slug]):
            for r in cache[slug][k]:
                key = (r[0], r[2], r[3], r[1])
                if key in seen:
                    continue
                seen.add(key)
                w.writerow(r + [''] * 6)  # hakem ve oran sütunları (ESPN'de yok)
                n[r[0]] = n.get(r[0], 0) + 1
print('amerika=' + sum(n.values()).__str__() + ' ' + ' '.join(f'{k}:{v}' for k, v in n.items()) + f' istek={len(jobs)}')
