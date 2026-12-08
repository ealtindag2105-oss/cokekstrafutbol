from concurrent.futures import ThreadPoolExecutor
import csv, json, sys, os, subprocess, unicodedata, re, difflib
from datetime import datetime, timedelta, timezone

# Eksik oyuncular: dünden 6 gün sonrasına kadar oynanacak/oynanan maçlardaki iki takım için
# - Premier League: Fantasy Premier League'in açık verisi (sakat, şüpheli, cezalı, oynayamaz + haber)
# - Tüm ligler: ilk 11 açıklanınca (maçtan ~1 saat önce) ESPN kadrosu; sezonun düzenli ilk 11 oyuncularından kadroda olmayan ya da yedek kalanlar
# - Tüm ligler: sarı kart cezası sınırındaki oyuncular (risk)
# - Etki: eksiklerin sezon gol + asist payından hücum katsayısı, eksik kaleci/defanstan rakibin gol beklentisi katsayısı
# Kullanım: python3 -I eksik.py <out klasörü>  (skorlar.csv'yi okur, eksik.csv yazar)
OUT = sys.argv[1]
SLUG = {
    'Süper Lig (Türkiye)': 'tur.1', 'Premier League (İngiltere)': 'eng.1', 'Championship (İngiltere 2)': 'eng.2',
    'La Liga (İspanya)': 'esp.1', 'La Liga 2 (İspanya 2)': 'esp.2', 'Serie A (İtalya)': 'ita.1', 'Serie B (İtalya 2)': 'ita.2',
    'Bundesliga (Almanya)': 'ger.1', '2. Bundesliga (Almanya 2)': 'ger.2', 'Ligue 1 (Fransa)': 'fra.1', 'Ligue 2 (Fransa 2)': 'fra.2',
    'Eredivisie (Hollanda)': 'ned.1', 'Liga Portugal (Portekiz)': 'por.1', 'Pro League (Belçika)': 'bel.1',
    'Premiership (İskoçya)': 'sco.1', 'Championship (İskoçya 2)': 'sco.2', 'Super League (Yunanistan)': 'gre.1',
    'Série A (Brezilya)': 'bra.1', 'MLS (ABD)': 'usa.1', 'Bundesliga (Avusturya)': 'aut.1', 'Superliga (Danimarka)': 'den.1', 'Saudi Pro League (Suudi Arabistan)': 'ksa.1',
}
# Sarı kart cezası: bu sayıya ulaşınca 1 maç ceza (Fransa'da kural farklı: atlanır). Bir eksiği "sınırda" sayılır.
YLIM = {'tur.1': [4], 'fra.1': [], 'fra.2': [], 'bra.1': [3, 6, 9, 12], 'usa.1': [], 'aut.1': [], 'den.1': [], 'ksa.1': [], 'cup': []}  # kupada sarı kart sayısı lig istatistiğinden ayrı tutulur; bilinmediği için risk yazılmaz
CUPS = {'Şampiyonlar Ligi': 'uefa.champions', 'Avrupa Ligi': 'uefa.europa', 'Konferans Ligi': 'uefa.europa.conf'}


def rslug(r, k):
    # Kadro ve istatistik: kupada takımın yerli ligi (takip ediliyorsa), yoksa kupanın kendisi
    if r['league'] in CUPS:
        lg = r.get('hlg' if k == 'h' else 'alg') or ''
        return SLUG.get(lg) or CUPS[r['league']]
    return SLUG[r['league']]
YDEF = [5, 10, 15]
BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/'
TR = {'hamstring': 'arka adale', 'knee': 'diz', 'ankle': 'ayak bileği', 'groin': 'kasık', 'calf': 'baldır', 'thigh': 'uyluk',
      'muscle': 'kas', 'foot': 'ayak', 'back': 'sırt', 'shoulder': 'omuz', 'illness': 'hastalık', 'knock': 'darbe', 'head': 'kafa',
      'hip': 'kalça', 'achilles': 'aşil', 'concussion': 'beyin sarsıntısı', 'adductor': 'adduktor', 'toe': 'ayak parmağı',
      'quad': 'ön adale', 'quadriceps': 'ön adale', 'wrist': 'bilek', 'hand': 'el', 'rib': 'kaburga', 'neck': 'boyun', 'leg': 'bacak',
      'injury': 'sakatlığı', 'unspecified': '', 'muscular': 'kas', 'minor': 'hafif', 'calf/achilles': 'baldır', 'broken': 'kırık', 'strain': 'zorlanma', 'fracture': 'kırık', 'surgery': 'ameliyat', 'ligament': 'bağ'}
AY = {'Jan': 'Oca', 'Feb': 'Şub', 'Mar': 'Mar', 'Apr': 'Nis', 'May': 'May', 'Jun': 'Haz', 'Jul': 'Tem', 'Aug': 'Ağu', 'Sep': 'Eyl', 'Oct': 'Eki', 'Nov': 'Kas', 'Dec': 'Ara'}


def get(url):
    r = subprocess.run(['curl', '-sfL', '--compressed', '--max-time', '30', url], capture_output=True)
    try:
        return json.loads(r.stdout) if r.returncode == 0 and r.stdout else {}
    except ValueError:
        return {}


def norm(s):
    s = unicodedata.normalize('NFKD', str(s).replace('ı', 'i').replace('İ', 'I').replace('ø', 'o').replace('ß', 'ss')).encode('ascii', 'ignore').decode().lower()
    return ' '.join(re.sub(r'[^a-z0-9 ]', ' ', s).split())


def tr_news(n):
    n = (n or '').strip()
    if not n:
        return ''
    m = re.search(r'(\d+)% chance of playing', n)
    out = []
    head = re.split(r' - |\. ', n)[0]
    if 'suspen' in n.lower():
        out.append('cezalı')
    elif re.search(r'match fitness', n, re.I):
        out.append('maç formunda değil')
    elif re.search(r'injur|knock|illness|strain|surgery|broken|fracture', n, re.I):
        t = ' '.join(x for x in (TR.get(w.lower(), w) for w in re.findall(r"[A-Za-z']+", head)) if x)
        out.append('sakatlık' if t in ('sakatlığı', '') else t)
    else:
        out.append(head)
    b = re.search(r'Expected back (\d+) (\w{3})', n)
    if b:
        out.append(f'dönüş {b.group(1)} {AY.get(b.group(2), b.group(2))}')
    elif 'Unknown return' in n:
        out.append('dönüş tarihi belli değil')
    if m:
        out.append(f'%{m.group(1)} oynama şansı')
    return ' · '.join(x for x in out if x)


def stats(a):
    s = {}
    for c in ((a.get('statistics') or {}).get('splits') or {}).get('categories', []):
        for x in c.get('stats', []):
            s[x['name']] = x.get('value') or 0
    apps = int(s.get('appearances', 0))
    return {'apps': apps, 'starts': max(0, apps - int(s.get('subIns', 0))), 'g': int(s.get('totalGoals', 0)), 'a': int(s.get('goalAssists', 0)),
            'yc': int(s.get('yellowCards', 0)), 'rc': int(s.get('redCards', 0))}


tr = timezone(timedelta(hours=3))
now = datetime.now(tr)
want = {f'{(now + timedelta(days=k)):%Y-%m-%d}' for k in range(-1, 7)}
with open(os.path.join(OUT, 'skorlar.csv'), encoding='utf-8') as f:
    ms = [r for r in csv.DictReader(f) if r['day'] in want and r.get('state') != 'ert' and (r['league'] in SLUG or r['league'] in CUPS) and r.get('hid') and r.get('aid')]
teams = {(rslug(r, k[0]), r[k]) for r in ms for k in ('hid', 'aid')}
with ThreadPoolExecutor(8) as ex:
    ros = dict(zip(teams, ex.map(lambda t: get(BASE + f'{t[0]}/teams/{t[1]}/roster'), teams)))
# İlk 11: başlamış ya da 90 dakika içinde başlayacak maçlar
soon = [r for r in ms if r.get('eid') and (r['state'] in ('in', 'post') or 0 <= (datetime.strptime(r['kickoff'], '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc) - now).total_seconds() <= 5400)]
with ThreadPoolExecutor(8) as ex:
    lus = dict(zip([r['eid'] for r in soon], ex.map(lambda r: get(BASE + f"{CUPS.get(r['league']) or SLUG[r['league']]}/summary?event={r['eid']}"), soon)))
fpl = get('https://fantasy.premierleague.com/api/bootstrap-static/')
fteams = {t['id']: t['name'] for t in fpl.get('teams', [])}
FAL = {'manchester city': 'Man City', 'manchester united': 'Man Utd', 'tottenham hotspur': 'Spurs', 'nottingham forest': "Nott'm Forest",
       'wolverhampton wanderers': 'Wolves', 'newcastle united': 'Newcastle', 'brighton hove albion': 'Brighton', 'west ham united': 'West Ham',
       'leeds united': 'Leeds', 'afc bournemouth': 'Bournemouth', 'ipswich town': 'Ipswich', 'leicester city': 'Leicester'}


def fpl_team(name):
    n = norm(name)
    if n in FAL:
        return FAL[n]
    c = {norm(v): v for v in fteams.values()}
    m = difflib.get_close_matches(n, list(c), 1, 0.6) or [k for k in c if k in n or n in k]
    return c[m[0]] if m else None


def player_of(roster, fp):
    names = [norm(fp.get('web_name')), norm(f"{fp.get('first_name')} {fp.get('second_name')}"), norm(fp.get('second_name'))]
    for a in roster:
        d = norm(a.get('displayName')), norm(a.get('lastName') or '')
        if names[1] == d[0] or (names[2] and names[2] == d[1]) or (names[0] and (names[0] == d[1] or f' {names[0]} ' in f' {d[0]} ')):
            return a
    return None


def side_info(r, k):
    slug, tid = rslug(r, k), r['hid' if k == 'h' else 'aid']
    j = ros.get((slug, tid)) or {}
    roster = j.get('athletes') or []
    tname = (j.get('team') or {}).get('displayName', '')
    P = {a['id']: dict(stats(a), name=a.get('displayName', ''), pos=(a.get('position') or {}).get('abbreviation', ''), id=a['id']) for a in roster}
    mx = max([p['starts'] for p in P.values()] + [1])
    tot = round(sum(p['g'] + 0.7 * p['a'] for p in P.values()), 1)
    inj, src = [], []
    # FPL (yalnızca Premier League): sakat, şüpheli, cezalı, oynayamaz
    if slug == 'eng.1' and fpl.get('elements'):
        ft = fpl_team(tname)
        for fp in fpl['elements']:
            if fteams.get(fp['team']) != ft or fp['status'] == 'a':
                continue
            news = fp.get('news') or ''
            if fp['status'] == 'u' and not re.search(r'injur|suspen|illness|knock', news, re.I):
                continue
            ch = fp.get('chance_of_playing_next_round')
            w = 1.0 if fp['status'] in ('i', 's', 'n', 'u') else (1 - (ch if ch is not None else 50) / 100)
            if w <= 0:
                continue
            a = player_of(roster, fp)
            p = P.get(a['id']) if a else None
            reason = {'i': 'sakat', 's': 'cezalı', 'n': 'oynayamaz', 'u': 'sakat', 'd': 'şüpheli'}[fp['status']]
            base = p or {'id': 'fpl' + str(fp['id']), 'name': f"{fp.get('first_name', '')} {fp.get('second_name', '')}".strip(), 'pos': {1: 'G', 2: 'D', 3: 'M', 4: 'F'}.get(fp.get('element_type'), ''), 'starts': 0, 'g': fp.get('goals_scored', 0), 'a': fp.get('assists', 0)}
            inj.append([base['id'], base['name'], base['pos'], reason, tr_news(news), base['starts'], base['g'], base['a'], round(w, 2)])
        src.append('fpl')
    # Düzenli oyuncular (ilk 11 karşılaştırması için)
    reg = sorted([p for p in P.values() if p['starts'] >= 3 or p['g'] + p['a'] > 0], key=lambda p: -(p['starts'] + 2 * p['g'] + p['a']))[:16]
    # Açıklanan ilk 11 (sayfa da maç penceresi açılınca canlı kontrol eder)
    lu = ''
    for t in (lus.get(r.get('eid')) or {}).get('rosters') or []:
        if t.get('homeAway') == ('home' if k == 'h' else 'away') and sum(1 for x in t.get('roster') or [] if x.get('starter')) >= 11:
            xi = [str(x['athlete']['id']) for x in t['roster'] if x.get('starter') and x.get('athlete')]
            sq = [str(x['athlete']['id']) for x in t['roster'] if x.get('athlete')]
            lu = f"{t.get('formation', '') or ''};{','.join(xi)};{','.join(sq)}"
            src.append('kadro')
    lim = YLIM['cup'] if r['league'] in CUPS else YLIM.get(slug, YDEF)
    risk = [f"{p['name']}~{p['yc']}" for p in sorted(P.values(), key=lambda p: -p['starts']) if p['starts'] >= 0.4 * mx and any(p['yc'] == L - 1 for L in lim)]
    enc = lambda rows: '|'.join('~'.join(str(x).replace('|', '/').replace('~', '-') for x in row) for row in rows)
    return [r['league'], r['day'], r['home'], r['away'], k, r.get('eid', ''), '+'.join(src), enc(inj),
            enc([[p['id'], p['name'], p['pos'], p['starts'], p['g'], p['a']] for p in reg]), tot, mx, enc([x.split('~') for x in risk[:6]]), lu,
            datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')]


rows = [side_info(r, k) for r in ms for k in ('h', 'a')]
with open(os.path.join(OUT, 'eksik.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f)
    w.writerow(['league', 'day', 'home', 'away', 'side', 'eid', 'src', 'inj', 'reg', 'tot', 'mx', 'risk', 'lu', 'updated'])
    w.writerows(rows)
print(f"eksik={len(rows)} sakat={sum(len(r[7].split('|')) for r in rows if r[7])} fpl={sum(1 for r in rows if 'fpl' in r[6])} kadro={sum(1 for r in rows if r[12])} roster_bos={sum(1 for t in ros.values() if not (t or {}).get('athletes'))}")
