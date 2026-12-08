# Sayfa kapalıyken gol bildirimi: kurulum (bir kez, ücretsiz)

1. https://dash.cloudflare.com adresinde ücretsiz hesap aç.
2. **Storage & Databases → KV → Create**: adı `futbol-abone`.
3. **Workers & Pages → Create → Worker**: adı `cokekstra-bildirim` → Deploy → **Edit code**: `worker.js` içeriğini yapıştır → Deploy.
4. Worker → **Settings → Bindings → Add → KV namespace**: değişken adı `SUBS`, namespace `futbol-abone`.
5. Worker → **Settings → Trigger events → Add → Cron**: `* * * * *` (her dakika).
6. Worker adresini (ör. `https://cokekstra-bildirim.KULLANICI.workers.dev`) `v3/draw.js` içindeki `FS.PUSH` satırına yaz, sonra esitle.sh + push.

Ücretsiz plan sınırları: günde 100.000 istek, KV'ye günde 1.000 yazma. Worker yalnızca skor değiştiğinde KV'ye yazar.
