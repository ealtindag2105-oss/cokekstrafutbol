import re, html, datetime, sys, os
SRC=sys.argv[1].rstrip('/')+'/'; V=SRC+'v3/'; O=sys.argv[2].rstrip('/')+'/'
idx=open(V+'index.html').read(); css=open(V+'style.css').read()
calc=open(V+'calc.js').read(); draw=open(V+'draw.js').read(); shim=open(SRC+'shim.js').read()+'\n'+open(SRC+'live.js').read(); d3js=open(SRC+'d3.min.js').read().replace('</script','<\\/script')
body=re.sub(r'<meta[^>]*>\n?|<link[^>]*>\n?|<script src="[^"]*"></script>\n?','',idx)
now=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3)))
stamp=now.strftime('%d.%m.%Y %H:%M')
body=body.replace('Her gün otomatik güncellenir · son maç:',f'Bu kopyadaki veriler {stamp} (TR saati) itibarıyla · son maç:')
assert 'itibarıyla' in body
body=body.replace('<div class="fs">',f'<div class="fs">\n  <p class="fs-snap">📦 Bu, panonun {stamp} anındaki kopyasıdır; skorlar ve tablolar kendiliğinden güncellenmez. Güncel hali için yeni dosya iste.</p>',1)
import os
PWA=len(sys.argv)>4 and sys.argv[4]=='pwa'
OUTDIR=os.path.dirname(os.path.abspath(sys.argv[3]))
LAZY={'eksik.csv','takvim.csv','h2h.csv'}  # yalnızca maç penceresi ve takım sayfasında gerekir
import hashlib
def yaz(ad, metin):
    # İçeriğe göre adlandırılmış dosya: değişmedikçe tarayıcı önbellekten okur
    h=hashlib.sha1(metin.encode()).hexdigest()[:10]; ad=ad.replace('*',h)
    p=os.path.join(OUTDIR,ad); os.makedirs(os.path.dirname(p),exist_ok=True)
    open(p,'w',encoding='utf-8').write(metin); return ad
def data(i,f):
    if not os.path.exists(O+f): return ''
    if PWA and f in LAZY:
        return f'<script type="text/plain" id="{i}" data-src="{yaz("veri/"+f.replace(".csv",".*.csv"), open(O+f,encoding="utf-8").read())}"></script>\n'
    t=open(O+f,encoding='utf-8').read().replace('</','<\\/')
    return f'<script type="text/plain" id="{i}">\n{t}</script>\n'
extra_css='''
:root { --cds-gap-sm: 8px; --cds-gap-md: 12px; --cds-gap-lg: 16px; --cds-gap-xl: 22px; --cds-pad-sm: 6px; --cds-pad-md: 10px; --cds-pad-lg: 18px;
  --cds-font-size-caption: 13px; --cds-font-size-body: 15px; --cds-font-size-heading: 22px; --cds-font-weight-medium: 600; --cds-chart-reference: #8a948e;
  --cds-shadow-popover: 0 4px 14px rgba(0,0,0,.2); --font-anthropic-sans: system-ui, -apple-system, 'Segoe UI', sans-serif; --font-anthropic-serif: Georgia, serif; }
* { box-sizing: border-box; }
html, body { margin: 0; background: #0b0c0f; }
body { padding: 0; overflow-x: clip; }
.fs { max-width: none; margin: 0; min-height: 100vh; border-radius: 0; }
.dash-select { font: inherit; font-size: 15px; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--color-border-line); background: var(--color-panel); color: var(--color-fg); max-width: 100%; }
.dash-skeleton { opacity: .5; }
.fs-toast { position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%); z-index: 50; max-width: calc(100% - 32px); white-space: pre-line; background: var(--ink); color: #fff; font-weight: 700; font-size: 16px; padding: 12px 18px; border-radius: 14px; border-bottom: 4px solid var(--gold); box-shadow: 0 8px 24px rgba(0,0,0,.35); }
.fs-snap.on { background: #0e2b20; color: #e9f5ec; }
.fs-snap { margin: 0; padding: 10px 14px; border-radius: 12px; background: var(--gold); color: var(--ink); font-weight: 600; font-size: 14px; }
'''
FONT_RE=re.compile(r"@import url\('(https://fonts\.googleapis\.com/[^']+)'\);\n?")
if PWA:
    # Yazı tipi sayfayı bekletmesin: @import yerine sonradan yüklenen bağlantı
    fm=FONT_RE.search(css)
    if fm:
        css=FONT_RE.sub('',css)
        font_link=f'<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="preconnect" href="https://a.espncdn.com">\n<link rel="stylesheet" href="{fm.group(1)}" media="print" onload="this.media=\'all\'">\n'
    else: font_link=''
else: font_link=''
pwa_head=('<link rel="manifest" href="manifest.webmanifest">\n<meta name="theme-color" content="#16181d">\n<link rel="apple-touch-icon" href="apple-touch-icon.png">\n<link rel="icon" type="image/png" href="ikon-192.png">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="Ekstra Futbol">\n<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">\n<script>if(\'serviceWorker\' in navigator)addEventListener(\'load\',()=>navigator.serviceWorker.register(\'sw.js\').catch(()=>{}));</script>\n') if PWA else ''
if PWA:
    head_css=f'<link rel="stylesheet" href="{yaz("stil.*.css", css)}">\n<style>\n{extra_css}\n</style>'
    scripts=f'<script src="{yaz("d3.*.js", open(SRC+"d3.min.js").read())}"></script>\n<script src="{yaz("app.*.js", shim+chr(10)+calc+chr(10)+draw)}"></script>'
else:
    head_css=f'<style>\n{css}\n{extra_css}\n</style>'
    scripts=f'<script>\n{d3js}\n</script>\n<script>\n{shim}\n</script>\n<script>\n{calc}\n</script>\n<script>\n{draw}\n</script>'
out=f'''<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Çok Ekstra Futbol</title>
{pwa_head}{font_link}<meta name="claude:search" content="Avrupa futbol ligleri ve Süper Lig için istatistik panosu. Günün maçları skor kartlarıyla, bahis oranlarından kazanma ve 2.5 üst olasılıkları, canlı ve biten skorlar, puan durumu, takım karşılaştırmaları ve grafikler. Gece mavisi ve turuncu, stadyum ve TV skorbordu görünümünde.">
{head_css}
</head>
<body data-stamp="{stamp}">
{body}
{data('d-matches','matches.csv')}{data('d-fixtures','fixtures.csv')}{data('d-skorlar','skorlar.csv')}{data('d-nba','basket.csv')}{data('d-eksik','eksik.csv')}{data('d-haberler','haberler.csv')}{data('d-golcu','golcu.csv')}{data('d-h2h','h2h.csv')}{data('d-takvim','takvim.csv')}
{scripts}
</body>
</html>
'''
open(sys.argv[3],'w',encoding='utf-8').write(out)
if PWA:
    import shutil
    for f in os.listdir(SRC+'pwa'):
        shutil.copy(SRC+'pwa/'+f, os.path.join(os.path.dirname(os.path.abspath(sys.argv[3])), f))
print(len(out))
