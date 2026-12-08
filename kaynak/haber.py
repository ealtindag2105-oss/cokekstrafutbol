"""Güncel futbol haber başlıkları: Türk spor sitelerinin RSS beslemelerinden başlık, bağlantı, kaynak ve saat.
Kullanım: python3 -I haber.py <out klasörü>  ->  out/haberler.csv"""
from concurrent.futures import ThreadPoolExecutor
from email.utils import parsedate_to_datetime
from datetime import datetime, timedelta, timezone
import csv, html, os, re, subprocess, sys

OUT = sys.argv[1]
FEEDS = [
    ('Habertürk', 'https://www.haberturk.com/rss/spor.xml'),
    ('Hürriyet', 'https://www.hurriyet.com.tr/rss/spor'),
    ('Sabah', 'https://www.sabah.com.tr/rss/spor.xml'),
    ('Sözcü', 'https://www.sozcu.com.tr/feeds-rss-category-spor'),
    ('CNN Türk', 'https://www.cnnturk.com/feed/rss/spor/news'),
]
# Futbol dışı sporlar ve futbol haberi olmayan içerikler
OTHER = re.compile(r'(?<![a-zçğıöşü])(nba|euroleague|eurocup|basketbol|basket|potada|smaç|alperen|şengün|voleybol|filenin|tenis|wimbledon|formula|f1\b|motogp|hentbol|boks|güreş|atletizm|yüzme|okçuluk|halter|judo|taekwondo|kayak|bilardo|satranç|golf|e-spor|espor|beşiktaş fibabanka|anadolu efes|fenerbahçe beko|türk telekom|bahçeşehir koleji|galatasaray mcdonald|vakıfbank|eczacıbaşı|zeren|melissa|ebrar|nfl|mlb|nhl|ufc|hentbol|voleybol|basketbol|tenisçi|raket)', re.I)
LINKOTHER = re.compile(r'(basketbol|basket|voleybol|tenis|hentbol|formula|motor|nba|euroleague|atletizm|bandirma|pizzabulls|fibabanka|efes|beko|-80-|-87-)', re.I)
JUNK = re.compile(r'(hangi kanalda|şifresiz|canlı izle|bugünkü maçlar|maç takvimi|iddaa|bahis|burç|hava durumu|altın fiyat|şans topu|loto)', re.I)


def get(url):
    try:
        return subprocess.run(['curl', '-sfL', '--compressed', '-A', 'Mozilla/5.0', '--max-time', '25', url],
                              check=True, capture_output=True).stdout.decode('utf-8', 'replace')
    except Exception:
        return ''


def tag(block, name):
    m = re.search(rf'<{name}[^>]*>(.*?)</{name}>', block, re.S)
    if not m:
        return ''
    t = re.sub(r'^\s*<!\[CDATA\[(.*?)\]\]>\s*$', r'\1', m.group(1), flags=re.S)
    return html.unescape(html.unescape(re.sub(r'<[^>]+>', '', t))).strip()


now = datetime.now(timezone.utc)
rows, seen = [], set()
with ThreadPoolExecutor(5) as ex:
    pages = list(ex.map(lambda f: (f[0], get(f[1])), FEEDS))
for src, xml in pages:
    for it in re.findall(r'<item[ >].*?</item>', xml, re.S):
        title, link = re.sub(r'\s+', ' ', tag(it, 'title')), tag(it, 'link')
        try:
            ts = parsedate_to_datetime(tag(it, 'pubDate')).astimezone(timezone.utc)
        except Exception:
            continue
        if not title or not link.startswith('https://') or now - ts > timedelta(hours=36) or ts - now > timedelta(hours=1):
            continue
        if OTHER.search(title) or JUNK.search(title) or LINKOTHER.search(link):
            continue
        key = re.sub(r'[^a-z0-9çğıöşü]', '', title.lower())[:60]
        if key in seen:
            continue
        seen.add(key)
        rows.append((ts, title, link, src))
rows.sort(key=lambda r: r[0], reverse=True)
rows = rows[:40]
os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT, 'haberler.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f)
    w.writerow(['ts', 'title', 'link', 'src'])
    for ts, title, link, src in rows:
        w.writerow([ts.strftime('%Y-%m-%dT%H:%M:%SZ'), title, link, src])
print(f'haberler={len(rows)} kaynak=' + ','.join(f'{s}:{sum(1 for r in rows if r[3] == s)}' for s, _ in FEEDS))
