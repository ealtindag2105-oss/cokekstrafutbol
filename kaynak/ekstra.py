"""Ek veriler (ESPN): gol/asist krallığı, aralarındaki son maçlar ve takımların kalan fikstürü.
skorlar.py'den sonra çalışır; ESPN takım numarasını sitedeki takım adına çevirmek için out/skorlar.csv'yi kullanır.
  out/golcu.csv   league,kind(g/a),rank,player,team,value,matches
  out/h2h.csv     eid,date,home,away,hg,ag          (önümüzdeki maçlar için son 5 karşılaşma)
  out/takvim.csv  league,team,date,opp,ha            (her takımın sıradaki 10 lig maçı)
Oyuncu adları, takım adları ve son karşılaşmalar kaynak klasöründeki ekstra-cache.json'da saklanır;
takvim günde bir kez (20 saatte bir) yenilenir.
Kullanım: python3 -I ekstra.py <out klasörü>"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import csv, json, os, subprocess, sys, time

OUT = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, 'ekstra-cache.json')
SLUG = {
    'Süper Lig (Türkiye)': 'tur.1', 'Premier League (İngiltere)': 'eng.1', 'Championship (İngiltere 2)': 'eng.2',
    'La Liga (İspanya)': 'esp.1', 'La Liga 2 (İspanya 2)': 'esp.2', 'Serie A (İtalya)': 'ita.1', 'Serie B (İtalya 2)': 'ita.2',
    'Bundesliga (Almanya)': 'ger.1', '2. Bundesliga (Almanya 2)': 'ger.2', 'Ligue 1 (Fransa)': 'fra.1', 'Ligue 2 (Fransa 2)': 'fra.2',
    'Eredivisie (Hollanda)': 'ned.1', 'Liga Portugal (Portekiz)': 'por.1', 'Pro League (Belçika)': 'bel.1',
    'Premiership (İskoçya)': 'sco.1', 'Championship (İskoçya 2)': 'sco.2', 'Super League (Yunanistan)': 'gre.1',
    'Série A (Brezilya)': 'bra.1', 'MLS (ABD)': 'usa.1', 'Bundesliga (Avusturya)': 'aut.1', 'Superliga (Danimarka)': 'den.1', 'Saudi Pro League (Suudi Arabistan)': 'ksa.1',
}
TOP = 10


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


def pmap(fn, items):
    with ThreadPoolExecutor(4) as ex:
        return list(ex.map(fn, items))


try:
    cache = json.load(open(CACHE))
except Exception:
    cache = {}
for k in ('ath', 'team', 'h2h', 'takvim'):
    cache.setdefault(k, {})

# ESPN takım numarası -> sitedeki ad, lig ve yaklaşan maçlar
name_of, lg_of, upcoming = {}, {}, []
with open(os.path.join(OUT, 'skorlar.csv'), encoding='utf-8') as f:
    for r in csv.DictReader(f):
        if r['league'] in SLUG:
            for tid, n in ((r['hid'], r['home']), (r['aid'], r['away'])):
                if tid:
                    name_of.setdefault(tid, n)
                    lg_of.setdefault(tid, r['league'])
        if r['state'] in ('pre', 'in') and r['eid']:
            upcoming.append(r)


def tname(tid, fallback=''):
    if tid in name_of:
        return name_of[tid]
    return cache['team'].get(tid) or fallback


# 1) Gol ve asist krallığı
def leaders(item):
    lg, slug = item
    return lg, slug, get(f'https://sports.core.api.espn.com/v2/sports/soccer/leagues/{slug}/seasons/2026/types/1/leaders')


lead = pmap(leaders, SLUG.items())
need_ath, need_team, picks = set(), set(), []
for lg, slug, j in lead:
    for c in (j or {}).get('categories', []):
        kind = {'goalsLeaders': 'g', 'assistsLeaders': 'a'}.get(c.get('name'))
        if not kind:
            continue
        for i, x in enumerate(c.get('leaders', [])[:TOP]):
            aref, tref = (x.get('athlete') or {}).get('$ref', ''), (x.get('team') or {}).get('$ref', '')
            aid, tid = aref.split('/athletes/')[-1].split('?')[0], tref.split('/teams/')[-1].split('?')[0]
            m = ''
            for part in (x.get('displayValue') or '').split(','):
                if part.strip().startswith('Matches'):
                    m = part.split(':')[-1].strip()
            picks.append((lg, kind, i + 1, aid, tid, int(x.get('value') or 0), m))
            if aid and aid not in cache['ath']:
                need_ath.add((aid, aref))
            if tid and tid not in name_of and tid not in cache['team']:
                need_team.add((tid, tref))


def athlete(it):
    aid, ref = it
    j = get(ref.replace('http://', 'https://'))
    return aid, (j or {}).get('displayName', '')


def team(it):
    tid, ref = it
    j = get(ref.replace('http://', 'https://'))
    return tid, (j or {}).get('displayName', '')


for aid, n in pmap(athlete, sorted(need_ath)):
    if n:
        cache['ath'][aid] = n
for tid, n in pmap(team, sorted(need_team)):
    if n:
        cache['team'][tid] = n
ng = 0
with open(os.path.join(OUT, 'golcu.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f)
    w.writerow(['league', 'kind', 'rank', 'player', 'team', 'value', 'matches'])
    for lg, kind, rank, aid, tid, v, m in picks:
        if cache['ath'].get(aid) and v > 0:
            w.writerow([lg, kind, rank, cache['ath'][aid], tname(tid), v, m])
            ng += 1

# 2) Aralarındaki son maçlar (yaklaşan maçlar için; ESPN son 5 karşılaşmayı verir)
SLUG_CUP = {'Şampiyonlar Ligi': 'uefa.champions', 'Avrupa Ligi': 'uefa.europa', 'Konferans Ligi': 'uefa.europa.conf'}


def h2h(r):
    slug = SLUG.get(r['league']) or SLUG_CUP.get(r['league'])
    if not slug:
        return r['eid'], None
    j = get(f"https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}/summary?event={r['eid']}")
    if j is None:
        return r['eid'], None
    out = []
    for s in j.get('seasonseries') or []:
        for e in s.get('events', []):
            if not (e.get('statusType') or {}).get('completed'):
                continue
            side = {c.get('homeAway'): c for c in e.get('competitors', [])}
            if 'home' not in side or 'away' not in side:
                continue
            out.append([e.get('date', '')[:10], tname(side['home']['team'].get('id', ''), side['home']['team'].get('displayName', '')),
                        tname(side['away']['team'].get('id', ''), side['away']['team'].get('displayName', '')),
                        side['home'].get('score', ''), side['away'].get('score', '')])
    out = sorted({tuple(x) for x in out}, reverse=True)[:6]
    return r['eid'], [list(x) for x in out]


todo = [r for r in upcoming if r['eid'] not in cache['h2h']]
for eid, v in pmap(h2h, todo):
    if v is not None:
        cache['h2h'][eid] = v
keep = {r['eid'] for r in upcoming}
cache['h2h'] = {k: v for k, v in cache['h2h'].items() if k in keep}
nh = 0
with open(os.path.join(OUT, 'h2h.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f)
    w.writerow(['eid', 'date', 'home', 'away', 'hg', 'ag'])
    for eid, v in cache['h2h'].items():
        for x in v:
            w.writerow([eid] + x)
            nh += 1

# 3) Takımların kalan lig fikstürü (20 saatte bir yenilenir)
now = datetime.now(timezone.utc)
stamp = cache['takvim'].get('_ts', '')
fresh = stamp and now - datetime.fromisoformat(stamp) < timedelta(hours=20)
if not fresh:
    def sched(tid):
        j = get(f'https://site.api.espn.com/apis/site/v2/sports/soccer/{SLUG[lg_of[tid]]}/teams/{tid}/schedule?fixture=true')
        if j is None:
            return tid, None
        out = []
        for e in j.get('events', []):
            c = (e.get('competitions') or [{}])[0]
            side = {x.get('homeAway'): x for x in c.get('competitors', [])}
            if 'home' not in side or 'away' not in side:
                continue
            ha = 'H' if side['home']['team'].get('id') == tid else 'A'
            o = side['away' if ha == 'H' else 'home']['team']
            out.append([e.get('date', '')[:16], o.get('id', ''), o.get('displayName', ''), ha])
        return tid, sorted(out)[:TOP]
    got = pmap(sched, sorted(lg_of))
    new = {tid: v for tid, v in got if v is not None}
    if len(new) >= 0.8 * len(lg_of):
        cache['takvim'] = dict(new, _ts=now.isoformat())
nt = 0
with open(os.path.join(OUT, 'takvim.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f)
    w.writerow(['league', 'team', 'date', 'opp', 'ha'])
    for tid, v in sorted(cache['takvim'].items()):
        if tid == '_ts' or tid not in lg_of:
            continue
        for d, oid, on, ha in v:
            if d >= now.strftime('%Y-%m-%dT%H:%M'):
                w.writerow([lg_of[tid], name_of[tid], d, tname(oid, on), ha])
                nt += 1
json.dump(cache, open(CACHE, 'w'), ensure_ascii=False)
print(f'golcu={ng} h2h={nh} ({len(cache["h2h"])} maç) takvim={nt} ({"önbellek" if fresh else "yenilendi"})')
