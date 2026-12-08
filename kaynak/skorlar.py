from concurrent.futures import ThreadPoolExecutor
import csv, json, sys, os, subprocess, unicodedata, re, difflib
from datetime import datetime, timedelta, timezone

OUT = sys.argv[1]
ESPN = {
    'T1': 'tur.1', 'E0': 'eng.1', 'E1': 'eng.2', 'SP1': 'esp.1', 'SP2': 'esp.2', 'I1': 'ita.1', 'I2': 'ita.2',
    'D1': 'ger.1', 'D2': 'ger.2', 'F1': 'fra.1', 'F2': 'fra.2', 'N1': 'ned.1', 'P1': 'por.1', 'B1': 'bel.1',
    'SC0': 'sco.1', 'SC1': 'sco.2', 'G1': 'gre.1', 'BRA': 'bra.1', 'USA': 'usa.1', 'AUT': 'aut.1', 'DEN': 'den.1', 'KSA': 'ksa.1',
}
NAMES = {
    'T1': 'Süper Lig (Türkiye)', 'E0': 'Premier League (İngiltere)', 'E1': 'Championship (İngiltere 2)',
    'SP1': 'La Liga (İspanya)', 'SP2': 'La Liga 2 (İspanya 2)', 'I1': 'Serie A (İtalya)', 'I2': 'Serie B (İtalya 2)',
    'D1': 'Bundesliga (Almanya)', 'D2': '2. Bundesliga (Almanya 2)', 'F1': 'Ligue 1 (Fransa)', 'F2': 'Ligue 2 (Fransa 2)',
    'N1': 'Eredivisie (Hollanda)', 'P1': 'Liga Portugal (Portekiz)', 'B1': 'Pro League (Belçika)',
    'SC0': 'Premiership (İskoçya)', 'SC1': 'Championship (İskoçya 2)', 'G1': 'Super League (Yunanistan)',
    'BRA': 'Série A (Brezilya)', 'USA': 'MLS (ABD)', 'AUT': 'Bundesliga (Avusturya)', 'DEN': 'Superliga (Danimarka)', 'KSA': 'Saudi Pro League (Suudi Arabistan)',
}
DROP = {'fc', 'cf', 'ac', 'as', 'sc', 'afc', 'cd', 'ud', 'rc', 'sd', 'ss', 'us', 'fk', 'sk', 'sv', 'vfb', 'vfl', 'tsg', 'bsc', 'ssc', 'kv', 'krc', 'rsc', 'fsv', 'club', 'de', 'calcio', 'the'}


def norm(s):
    s = unicodedata.normalize('NFKD', s.replace('ı', 'i').replace('İ', 'I')).encode('ascii', 'ignore').decode().lower()
    return ' '.join(w for w in re.sub(r'[^a-z0-9 ]', ' ', s).split() if w not in DROP)


ALIAS = {'istanbul basaksehir': 'Buyuksehyr', 'basaksehir': 'Buyuksehyr', 'fc cologne': 'FC Koln', 'cologne': 'FC Koln', 'sporting cp': 'Sp Lisbon', 'heart of midlothian': 'Hearts', 'racing santander': 'Santander', 'deportivo': 'La Coruna', 'deportivo la coruna': 'La Coruna', 
    'queens park rangers': 'QPR', 'wolverhampton wanderers': 'Wolves', 'athletic': 'Ath Bilbao', 'athletic bilbao': 'Ath Bilbao',
    'atletico madrid': 'Ath Madrid', 'stade rennais': 'Rennes', 'manchester united': 'Man United', 'manchester city': 'Man City',
    'nottingham forest': "Nott'm Forest", 'sheffield wednesday': 'Sheffield Weds', 'sheffield united': 'Sheffield United',
    'paris saint germain': 'Paris SG', 'internazionale': 'Inter', 'bayer leverkusen': 'Leverkusen', 'borussia monchengladbach': "M'gladbach",
    'eintracht frankfurt': 'Ein Frankfurt', 'real sociedad': 'Sociedad', 'celta vigo': 'Celta', 'rayo vallecano': 'Vallecano',
    'espanyol': 'Espanol', 'olympiacos': 'Olympiakos', 'sporting': 'Sp Lisbon', 'sporting braga': 'Braga', 'vitoria guimaraes': 'Guimaraes',
    'west bromwich albion': 'West Brom', 'tottenham hotspur': 'Tottenham', 'brighton hove albion': 'Brighton', 'borussia dortmund': 'Dortmund',
    'bayern munich': 'Bayern Munich', 'olympique lyonnais': 'Lyon', 'olympique marseille': 'Marseille', 'ad alcorcon': 'Alcorcon',
}


def best(name, teams):
    n = norm(name)
    a = ALIAS.get(n)
    if a and a in teams:
        return a
    def score(t):
        m = norm(t)
        if not m or not n:
            return 0
        if m == n:
            return 3
        if f' {m} ' in f' {n} ' or f' {n} ' in f' {m} ':
            return 2
        return difflib.SequenceMatcher(None, m, n).ratio() + (0.3 if m.split()[0] == n.split()[0] else 0)
    top = max(teams, key=score, default=None)
    return top if top and score(top) >= 0.62 else None


def dec(v):
    try:
        x = float(str(v).replace('+', ''))
    except (TypeError, ValueError):
        return ''
    if not x:
        return ''
    return f'{(1 + x / 100) if x > 0 else (1 + 100 / -x):.2f}'


def odds(c):
    o = (c.get('odds') or [{}])[0] or {}
    ml = o.get('moneyline') or {}
    pick = lambda d: ((d or {}).get('close') or (d or {}).get('open') or {}).get('odds')
    oh, od, oa = dec(pick(ml.get('home'))), dec(pick(ml.get('draw'))), dec(pick(ml.get('away')))
    if not (oh and od and oa):
        oh = od = oa = ''
    ov = un = ''
    if o.get('overUnder') == 2.5:
        t = o.get('total') or {}
        ov, un = dec(pick(t.get('over'))), dec(pick(t.get('under')))
        if not (ov and un):
            ov = un = ''
    return [oh, od, oa, ov, un]


LIVE = ['hpos', 'apos', 'hsh', 'ash', 'hsot', 'asot', 'hcor', 'acor', 'hfl', 'afl', 'hyc', 'ayc', 'hrc', 'arc', 'olay', 'lh', 'ld', 'la', 'lline', 'lov', 'lun']


def lodds(c):
    o = (c.get('odds') or [{}])[0] or {}
    ml, t = o.get('moneyline') or {}, o.get('total') or {}
    cur = lambda d: ((d or {}).get('current') or {})
    lh, ld, la = dec(cur(ml.get('home')).get('odds')), dec(cur(ml.get('draw')).get('odds')), dec(cur(ml.get('away')).get('odds'))
    if not (lh and ld and la):
        lh = ld = la = ''
    ov, un = cur(t.get('over')), cur(t.get('under'))
    m = re.match(r'[ou]([\d.]+)', str(ov.get('line', '')))
    line, lov, lun = (m.group(1) if m else ''), dec(ov.get('odds')), dec(un.get('odds'))
    if not (line and lov and lun):
        line = lov = lun = ''
    return [lh, ld, la, line, lov, lun]


def live(c, side, state):
    if state not in ('in', 'post'):
        return [''] * len(LIVE)
    lo = lodds(c) if state == 'in' else [''] * 6
    st = {k: {t['name']: t.get('displayValue', '') for t in side[k].get('statistics', [])} for k in ('home', 'away')}
    ids = {side['home']['team'].get('id'): 'h', side['away']['team'].get('id'): 'a'}
    card = {'hy': 0, 'ay': 0, 'hr': 0, 'ar': 0}
    ev = []
    for d in c.get('details', []):
        t = (d.get('type') or {}).get('text', '')
        w = ids.get((d.get('team') or {}).get('id'), '')
        clk = (d.get('clock') or {}).get('displayValue', '')
        who = ((d.get('athletesInvolved') or [{}])[0] or {}).get('displayName', '')
        if 'Yellow Card' in t or 'Red Card' in t:
            red = 'Red' in t
            if w:
                card[w + ('r' if red else 'y')] += 1
            ev.append(f"{clk}~{'R' if red else 'Y'}~{who}~{w}")
        elif d.get('scoringPlay') or 'Goal' in t or 'Penalty - Scored' in t:
            ev.append(f"{clk}~{'O' if 'Own Goal' in t else 'P' if 'Penalty' in t else 'G'}~{who}~{w}")
    g = lambda k, n: st[k].get(n, '')
    return [g('home', 'possessionPct'), g('away', 'possessionPct'), g('home', 'totalShots'), g('away', 'totalShots'),
            g('home', 'shotsOnTarget'), g('away', 'shotsOnTarget'), g('home', 'wonCorners'), g('away', 'wonCorners'),
            g('home', 'foulsCommitted'), g('away', 'foulsCommitted'), card['hy'], card['ay'], card['hr'], card['ar'], '|'.join(ev).replace(',', ' ')] + lo


def get(url):
    r = subprocess.run(['curl', '-sfL', '--compressed', '--max-time', '30', url], capture_output=True)
    return json.loads(r.stdout) if r.returncode == 0 and r.stdout else {}


teams = {}
with open(os.path.join(OUT, 'matches.csv'), encoding='utf-8') as f:
    for r in csv.DictReader(f):
        teams.setdefault(r['league'], set()).update([r['home'], r['away']])
with open(os.path.join(OUT, 'fixtures.csv'), encoding='utf-8') as f:
    for r in csv.DictReader(f):
        teams.setdefault(r['league'], set()).update([r['home'], r['away']])

tr = timezone(timedelta(hours=3))
now = datetime.now(tr)
# Geçen 4 gün (biten maçlar) ve önümüzdeki 13 gün (bu ve gelecek haftanın fikstürü ve oranları)
days = [f'{(now + timedelta(days=k)):%Y%m%d}' for k in range(-4, 14)]
rows, miss, seen = [], [], set()
for code, slug in ESPN.items():
    lg = NAMES[code]
    with ThreadPoolExecutor(8) as ex:
        evs = [e for j in ex.map(get, [f'https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}/scoreboard?dates={d}' for d in days]) for e in j.get('events', [])]
    for e in evs:
        if e.get('id') in seen:
            continue
        seen.add(e.get('id'))
        c = e['competitions'][0]
        side = {x['homeAway']: x for x in c['competitors']}
        if 'home' not in side or 'away' not in side:
            continue
        h, a = best(side['home']['team']['displayName'], teams.get(lg, ())), best(side['away']['team']['displayName'], teams.get(lg, ()))
        if not h or not a:
            miss.append(f"{lg}: {side['home']['team']['displayName']} - {side['away']['team']['displayName']}")
            continue
        st = e['status']['type']
        ko = datetime.strptime(e['date'], '%Y-%m-%dT%H:%MZ').replace(tzinfo=timezone.utc)
        rows.append([lg, f'{ko.astimezone(tr):%Y-%m-%d}', h, a, side['home'].get('score', ''), side['away'].get('score', ''),
                     ('ert' if any(k in st.get('name', '') for k in ('POSTPONED', 'CANCELED', 'ABANDONED', 'SUSPENDED')) else st.get('state', '')), e['status'].get('displayClock', ''), ko.strftime('%Y-%m-%dT%H:%M:%SZ')] + odds(c) + live(c, side, ('ert' if any(k in st.get('name', '') for k in ('POSTPONED', 'CANCELED', 'ABANDONED', 'SUSPENDED')) else st.get('state', ''))))
        rows[-1] += [side['home']['team'].get('id', ''), side['away']['team'].get('id', ''), e.get('id', '')]
# Avrupa kupaları: takım adları yerli ligdeki adına çevrilir (istatistikleri oradan gelsin); yerli ligi takip edilmeyen takım ESPN adıyla kalır
CUPS = {'uefa.champions': 'Şampiyonlar Ligi', 'uefa.europa': 'Avrupa Ligi', 'uefa.europa.conf': 'Konferans Ligi'}
home_lg = {t: lg for lg, ts in teams.items() for t in ts}
allt = set(home_lg)


# ESPN takım numarası -> yerli ligdeki ad (aynı takımın lig maçlarından)
by_id = {}
for r in rows:
    by_id.setdefault(r[-3], r[2]); by_id.setdefault(r[-2], r[3])


def cup_name(n, tid):
    if tid and tid in by_id:
        return by_id[tid]
    k = norm(n)
    a = ALIAS.get(k)
    if a in allt:
        return a
    exact = [t for t in allt if norm(t) == k]
    return exact[0] if len(exact) == 1 else None


for row in rows:
    row += ['', '']
for slug, lg in CUPS.items():
    with ThreadPoolExecutor(8) as ex:
        evs = [e for j in ex.map(get, [f'https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}/scoreboard?dates={d}' for d in days]) for e in j.get('events', [])]
    for e in evs:
        if e.get('id') in seen:
            continue
        seen.add(e.get('id'))
        c = e['competitions'][0]
        side = {x['homeAway']: x for x in c['competitors']}
        if 'home' not in side or 'away' not in side:
            continue
        hn, an = side['home']['team']['displayName'], side['away']['team']['displayName']
        h, a = cup_name(hn, side['home']['team'].get('id', '')) or hn, cup_name(an, side['away']['team'].get('id', '')) or an
        st = e['status']['type']
        state = 'ert' if any(k in st.get('name', '') for k in ('POSTPONED', 'CANCELED', 'ABANDONED', 'SUSPENDED')) else st.get('state', '')
        ko = datetime.strptime(e['date'], '%Y-%m-%dT%H:%MZ').replace(tzinfo=timezone.utc)
        rows.append([lg, f'{ko.astimezone(tr):%Y-%m-%d}', h, a, side['home'].get('score', ''), side['away'].get('score', ''), state, e['status'].get('displayClock', ''), ko.strftime('%Y-%m-%dT%H:%M:%SZ')]
                    + odds(c) + live(c, side, state) + [side['home']['team'].get('id', ''), side['away']['team'].get('id', ''), e.get('id', ''), home_lg.get(h, ''), home_lg.get(a, '')])
with open(os.path.join(OUT, 'skorlar.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f)
    w.writerow(['league', 'day', 'home', 'away', 'hg', 'ag', 'state', 'clock', 'kickoff', 'updated', 'oh', 'od', 'oa', 'o25', 'u25'] + LIVE + ['hid', 'aid', 'eid', 'hlg', 'alg'])
    stamp = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    w.writerows(r[:9] + [stamp] + r[9:] for r in rows)
print(f'skorlar={len(rows)} kupa={sum(1 for r in rows if r[0] in CUPS.values())} kupa_yerli_eslesen={sum(1 for r in rows if r[0] in CUPS.values() for x in r[-2:] if x)} eslesmeyen={len(miss)}')
for m in miss[:20]:
    print('  eslesmedi:', m)
