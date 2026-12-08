import csv, io, sys, os, subprocess

OUT = sys.argv[1]
SEASON = '2627'
NAMES = {
    'T1': 'Süper Lig (Türkiye)',
    'E0': 'Premier League (İngiltere)', 'E1': 'Championship (İngiltere 2)',
    'SP1': 'La Liga (İspanya)', 'SP2': 'La Liga 2 (İspanya 2)',
    'I1': 'Serie A (İtalya)', 'I2': 'Serie B (İtalya 2)',
    'D1': 'Bundesliga (Almanya)', 'D2': '2. Bundesliga (Almanya 2)',
    'F1': 'Ligue 1 (Fransa)', 'F2': 'Ligue 2 (Fransa 2)',
    'N1': 'Eredivisie (Hollanda)', 'P1': 'Liga Portugal (Portekiz)',
    'B1': 'Pro League (Belçika)',
    'SC0': 'Premiership (İskoçya)', 'SC1': 'Championship (İskoçya 2)',
    'G1': 'Super League (Yunanistan)',
}
COLS = ['FTHG', 'FTAG', 'HS', 'AS', 'HST', 'AST', 'HC', 'AC', 'HY', 'AY', 'HR', 'AR']


def get(url):
    b = subprocess.run(['curl', '-sfL', '--max-time', '60', url], check=True, capture_output=True).stdout
    return b.decode('utf-8-sig', errors='replace')


def iso(d):
    dd, mm, yy = d.split('/')
    return f"{'20' + yy if len(yy) == 2 else yy}-{mm}-{dd}"


os.makedirs(OUT, exist_ok=True)
n = 0
with open(os.path.join(OUT, 'matches.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f)
    w.writerow(['league', 'date', 'home', 'away', 'hg', 'ag', 'hs', 'as', 'hst', 'ast', 'hc', 'ac', 'hy', 'ay', 'hr', 'ar', 'ref', 'oh', 'od', 'oa', 'o25', 'u25'])
    for code, name in NAMES.items():
        for r in csv.DictReader(io.StringIO(get(f'https://www.football-data.co.uk/mmz4281/{SEASON}/{code}.csv'))):
            if not r.get('HomeTeam') or r.get('FTHG', '') == '':
                continue
            w.writerow([name, iso(r['Date']), r['HomeTeam'], r['AwayTeam']] + [r.get(c, '') for c in COLS] + [r.get(c, '') for c in ('Referee', 'AvgH', 'AvgD', 'AvgA', 'Avg>2.5', 'Avg<2.5')])
            n += 1
k = 0
with open(os.path.join(OUT, 'fixtures.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f)
    w.writerow(['league', 'date', 'time', 'home', 'away', 'oh', 'od', 'oa', 'o25', 'u25', 'ref'])
    for r in csv.DictReader(io.StringIO(get('https://www.football-data.co.uk/fixtures.csv'))):
        if r.get('Div') in NAMES and r.get('HomeTeam'):
            w.writerow([NAMES[r['Div']], iso(r['Date']), r.get('Time', ''), r['HomeTeam'], r['AwayTeam']] + [r.get(c, '') for c in ('AvgH', 'AvgD', 'AvgA', 'Avg>2.5', 'Avg<2.5', 'Referee')])
            k += 1
print(f'matches={n} fixtures={k}')
if n < 1000:
    sys.exit('too few matches, something went wrong')
