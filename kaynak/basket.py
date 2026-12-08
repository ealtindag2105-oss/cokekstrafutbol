from concurrent.futures import ThreadPoolExecutor
import csv, json, sys, os, subprocess
from datetime import datetime, timedelta, timezone

# NBA maçları (ESPN herkese açık skor servisi): dün, bugün, yarın, 2 gün sonra (TR günü)
# Skor, çeyrekler, rekorlar, oranlar (kazanır, handikap, toplam sayı), lider oyuncular, takım istatistikleri.
OUT = sys.argv[1]
BASE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/'
COLS = ['league', 'day', 'kickoff', 'state', 'clock', 'period', 'dclock', 'home', 'away', 'hab', 'aab', 'hlogo', 'alogo',
        'hs', 'as', 'hrec', 'arec', 'hrec2', 'arec2', 'hq', 'aq', 'oh', 'oa', 'spread', 'total',
        'hppg', 'appg', 'hfg', 'afg', 'h3p', 'a3p', 'hreb', 'areb', 'hast', 'aast', 'hldr', 'aldr', 'updated', 'hinj', 'ainj']


def get(url):
    r = subprocess.run(['curl', '-sfL', '--compressed', '--max-time', '30', url], capture_output=True)
    try:
        return json.loads(r.stdout) if r.returncode == 0 and r.stdout else {}
    except ValueError:
        return {}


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
    pick = lambda d: ((d or {}).get('close') or (d or {}).get('current') or (d or {}).get('open') or {}).get('odds')
    oh, oa = dec(pick(ml.get('home'))), dec(pick(ml.get('away')))
    if not (oh and oa):
        oh = oa = ''
    return [oh, oa, o.get('spread', ''), o.get('overUnder', '')]


ST = {'Out': 'oynamıyor', 'Day-To-Day': 'şüpheli', 'Questionable': 'şüpheli', 'Doubtful': 'büyük ihtimalle yok', 'Probable': 'muhtemelen oynar', 'Suspension': 'cezalı'}
BODY = {'Knee': 'diz', 'Ankle': 'ayak bileği', 'Foot': 'ayak', 'Back': 'sırt', 'Hamstring': 'arka adale', 'Hip': 'kalça', 'Shoulder': 'omuz',
        'Calf': 'baldır', 'Groin': 'kasık', 'Toe': 'ayak parmağı', 'Wrist': 'bilek', 'Hand': 'el', 'Finger': 'parmak', 'Illness': 'hastalık',
        'Concussion': 'beyin sarsıntısı', 'Achilles': 'aşil', 'Thigh': 'uyluk', 'Elbow': 'dirsek', 'Rest': 'dinlendirme', 'Personal': 'kişisel neden',
        'Quadriceps': 'ön adale', 'Abdomen': 'karın', 'Neck': 'boyun', 'Head': 'kafa', 'Leg': 'bacak', 'Chest': 'göğüs', 'Not Injury Related': 'sakatlık dışı'}
DET = {'Not Specified': '', 'Sprain': 'burkulma', 'Soreness': 'ağrı', 'Strain': 'zorlanma', 'Fracture': 'kırık', 'Surgery': 'ameliyat', 'Contusion': 'darbe', 'Tear': 'yırtık',
       'Bruise': 'darbe', 'Tendinitis': 'tendinit', 'Inflammation': 'iltihap', 'Tightness': 'gerginlik', 'Spasms': 'kramp'}


def inj(j, team_id):
    out = []
    for t in j.get('injuries') or []:
        if str((t.get('team') or {}).get('id')) != str(team_id):
            continue
        for i in t.get('injuries') or []:
            d = i.get('details') or {}
            what = ' '.join(x for x in (BODY.get(d.get('type', ''), d.get('type', '')), DET.get(d.get('detail', ''), d.get('detail', ''))) if x)
            ret = d.get('returnDate', '')
            out.append('~'.join(str(x).replace('|', '/').replace('~', '-') for x in ((i.get('athlete') or {}).get('displayName', ''), (i.get('athlete') or {}).get('position', {}).get('abbreviation', ''), ST.get(i.get('status', ''), i.get('status', '')), what, ret[5:10] if ret else '')))
    return '|'.join(out)


def summary(eid):
    return get(BASE + f'summary?event={eid}')


def pickcenter(j):
    p = (j.get('pickcenter') or [{}])[0] or {}
    oh, oa = dec((p.get('homeTeamOdds') or {}).get('moneyLine')), dec((p.get('awayTeamOdds') or {}).get('moneyLine'))
    if not (oh and oa):
        oh = oa = ''
    return [oh, oa, p.get('spread', ''), p.get('overUnder', '')]


def stat(t, *names):
    s = {x['name']: x.get('displayValue', '') for x in t.get('statistics', [])}
    for n in names:
        if s.get(n):
            return s[n]
    return ''


def rec(t, kind):
    for r in t.get('records', []):
        if r.get('type') == kind or (kind == 'total' and r.get('name') == 'overall'):
            return r.get('summary', '')
    return ''


def leaders(t):
    lab = {'pointsPerGame': 'sayı', 'points': 'sayı', 'reboundsPerGame': 'ribaund', 'rebounds': 'ribaund', 'assistsPerGame': 'asist', 'assists': 'asist'}
    out = []
    for l in t.get('leaders', []):
        if l.get('name') in lab and l.get('leaders'):
            x = l['leaders'][0]
            out.append(f"{x.get('athlete', {}).get('shortName', '')} {x.get('displayValue', '')} {lab[l['name']]}".replace(',', ' '))
    return ' · '.join(out[:3])


tr = timezone(timedelta(hours=3))
now = datetime.now(tr)
days = [f'{(now + timedelta(days=k)):%Y%m%d}' for k in (-2, -1, 0, 1, 2)]
with ThreadPoolExecutor(5) as ex:
    evs = [e for j in ex.map(get, [BASE + f'scoreboard?dates={d}' for d in days]) for e in j.get('events', [])]
rows, seen, need = [], set(), []
# Sezon sayı ortalaması: yalnızca başlamamış maçlarda doğru gelir (başlayınca maçın skoru yazılır); takım başına topla
ppg = {}
for e in evs:
    if e['status']['type'].get('state') == 'pre':
        for t in e['competitions'][0]['competitors']:
            v = stat(t, 'avgPoints')
            if v:
                ppg[t['team']['displayName']] = v
want = {f'{(now + timedelta(days=k)):%Y-%m-%d}' for k in (-1, 0, 1, 2)}
for e in evs:
    if e.get('id') in seen:
        continue
    seen.add(e.get('id'))
    c = e['competitions'][0]
    side = {x['homeAway']: x for x in c['competitors']}
    if 'home' not in side or 'away' not in side:
        continue
    ko = datetime.strptime(e['date'], '%Y-%m-%dT%H:%MZ').replace(tzinfo=timezone.utc)
    day = f'{ko.astimezone(tr):%Y-%m-%d}'
    if day not in want:
        continue
    st = e['status']
    state = 'ert' if any(k in st['type'].get('name', '') for k in ('POSTPONED', 'CANCELED', 'SUSPENDED')) else st['type'].get('state', '')
    h, a = side['home'], side['away']
    pre = state == 'pre'
    o = odds(c)
    if not o[0]:
        need.append(len(rows))
    rows.append(['NBA', day, ko.strftime('%Y-%m-%dT%H:%M:%SZ'), state, st['type'].get('shortDetail', ''), st.get('period', ''), st.get('displayClock', ''),
                 h['team']['displayName'], a['team']['displayName'], h['team'].get('abbreviation', ''), a['team'].get('abbreviation', ''),
                 h['team'].get('logo', ''), a['team'].get('logo', ''),
                 '' if pre else h.get('score', ''), '' if pre else a.get('score', ''),
                 rec(h, 'total'), rec(a, 'total'), rec(h, 'home'), rec(a, 'road'),
                 '-'.join(x.get('displayValue', '') for x in h.get('linescores', [])), '-'.join(x.get('displayValue', '') for x in a.get('linescores', []))]
                + o + [ppg.get(h['team']['displayName'], ''), ppg.get(a['team']['displayName'], ''), stat(h, 'fieldGoalPct'), stat(a, 'fieldGoalPct'),
                       stat(h, 'threePointFieldGoalPct', 'threePointPct'), stat(a, 'threePointFieldGoalPct', 'threePointPct'),
                       stat(h, 'avgRebounds') if pre else stat(h, 'rebounds'), stat(a, 'avgRebounds') if pre else stat(a, 'rebounds'),
                       stat(h, 'avgAssists') if pre else stat(h, 'assists'), stat(a, 'avgAssists') if pre else stat(a, 'assists'),
                       leaders(h), leaders(a), datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')])
    rows[-1] += [h['team'].get('id', ''), a['team'].get('id', ''), e['id']]
# Oynanmış ya da oynanan maçlarda skor servisinde oran kalmıyor: maç özetindeki maç öncesi oranları al
# Maç özeti: sakat/eksik oyuncular (her maç) ve oynanmış maçlarda maç öncesi oranlar
with ThreadPoolExecutor(6) as ex:
    sums = list(ex.map(summary, [r[-1] for r in rows]))
for i, (r, j) in enumerate(zip(rows, sums)):
    if i in need:
        r[21:25] = pickcenter(j)
    hid, aid, eid = r[-3:]
    rows[i] = r[:-3] + [inj(j, hid), inj(j, aid), eid]
with open(os.path.join(OUT, 'basket.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f)
    w.writerow(COLS)
    w.writerows(r[:-1] for r in rows)
print(f'basket={len(rows)} oransiz={sum(1 for r in rows if not r[21])} sakat={sum(len(x.split("|")) for r in rows for x in r[-3:-1] if x)}')
