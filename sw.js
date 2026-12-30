// Menyimpan file aplikasi supaya kasir bisa dibuka tanpa internet. Naikkan VERSI setiap ada perubahan.
const VERSI = 'kasir-7'
const FILE = ['./', 'index.html', 'gaya.css', 'manifest.webmanifest', 'js/alamat.js', 'js/inti.js', 'js/simpan.js', 'js/kirim.js',
  'js/layar.js', 'js/main.js', 'ikon/ikon-192.png', 'ikon/ikon-512.png',
  'foto/BTL-MANIS.webp', 'foto/BTL-MIX.webp', 'foto/BTL-PAHIT.webp', 'foto/BTL-LOHANKO.webp', 'foto/BTL-KCHIJAU.webp',
  'foto/BTL-BARLEY.webp', 'foto/CUP.webp', 'foto/qris.png']

self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSI).then(c => c.addAll(FILE.map(f => new Request(f, { cache: 'reload' }))))))
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith('kasir-') && n !== VERSI) await caches.delete(n)
  await self.clients.claim()
})()))
self.addEventListener('message', e => { if (e.data === 'PAKAI') self.skipWaiting() })
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  e.respondWith(caches.open(VERSI).then(async c => await c.match(e.request, { ignoreSearch: true }) ?? fetch(e.request)))
})
