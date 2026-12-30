// Aturan kasir murni: tidak menyentuh layar, penyimpanan, atau jaringan.

export function tambahItem(keranjang, produk) {
  if (keranjang.some(i => i.produk === produk.id)) {
    return keranjang.map(i => i.produk === produk.id ? { ...i, jumlah: i.jumlah + 1 } : i)
  }
  return [...keranjang, { produk: produk.id, barang: produk.barang, jumlah: 1, harga: produk.harga }]
}

export function kurangiItem(keranjang, produkId) {
  return keranjang
    .map(i => i.produk === produkId ? { ...i, jumlah: i.jumlah - 1 } : i)
    .filter(i => i.jumlah > 0)
}

export const totalKeranjang = keranjang => keranjang.reduce((t, i) => t + i.jumlah * i.harga, 0)

export const kembalian = (total, diterima) => diterima < total ? null : diterima - total

// Indonesia Barat selalu UTC+7, jadi hasilnya benar walau zona waktu HP salah.
const waktuWib = waktu => new Date(waktu.getTime() + 7 * 3600000).toISOString().slice(0, 19) + '+07:00'

export const tanggalWib = waktu => waktuWib(waktu).slice(0, 10)

export const idShift = (gerai, waktu, urutan) => `${gerai}-${tanggalWib(waktu)}-${urutan}`

export const geraiDariShift = shiftId => shiftId.match(/^(.+)-\d{4}-\d{2}-\d{2}-\d+$/)[1]

/** Data yang tersimpan sebelum ada pilihan gerai hanya memuat satu gerai. */
export const daftarGerai = master => master.daftarGerai ?? [master.gerai]

export function buatCatatan({ gerai, shiftId, karyawan, jenis, data }, waktu = new Date()) {
  return { id: crypto.randomUUID(), gerai, shiftId, karyawan, jenis, waktu: waktuWib(waktu), data }
}

export const periksaJumlah = teks => /^\d{1,9}$/.test(teks) ? Number(teks) : null

export const rupiah = angka => 'Rp' + String(angka).replace(/\B(?=(\d{3})+$)/g, '.')

export function bisaDibatalkan(catatanShift, idJual) {
  return catatanShift.some(c => c.jenis === 'jual' && c.id === idJual) &&
    !catatanShift.some(c => c.jenis === 'tutup' || (c.jenis === 'batal' && c.data.idJual === idJual))
}

export const BARANG = [
  ['BTL-MANIS', 'Botol Manis'], ['BTL-MIX', 'Botol Spesial Mix'], ['BTL-PAHIT', 'Botol Pahit'],
  ['BTL-LOHANKO', 'Botol Lohanko'], ['BTL-KCHIJAU', 'Botol Kacang Hijau'], ['BTL-BARLEY', 'Botol Barley'], ['CUP', 'Cup liang teh hangat']
].map(([id, nama]) => ({ id, nama }))

/** Selama fungsi masih berjalan, panggilan berikutnya diabaikan (ketukan ganda). */
export function sekali(fungsi) {
  let jalan = false
  return async (...isi) => {
    if (jalan) return
    jalan = true
    try { return await fungsi(...isi) } finally { jalan = false }
  }
}

export async function cekPin(pin, karyawan) {
  const sidik = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(karyawan.garam + pin))
  return [...new Uint8Array(sidik)].map(b => b.toString(16).padStart(2, '0')).join('') === karyawan.sidikPin
}

/** asalLokal hanya diisi saat pengembangan di localhost. */
export function bacaAktivasi(hash, asalLokal = null) {
  try {
    const { url, kode } = JSON.parse(atob(hash.match(/^#aktif=([\w-]+)$/)[1].replace(/-/g, '+').replace(/_/g, '/')))
    const google = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)
    const lokal = asalLokal !== null && url === asalLokal + '/tiruan'
    return (google || lokal) && typeof kode === 'string' && kode ? { url, kode } : null
  } catch {
    return null
  }
}

const kunciDari = async (kunci, untuk) => crypto.subtle.deriveKey(
  { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('kasir'), iterations: 200000 },
  await crypto.subtle.importKey('raw', new TextEncoder().encode(kunci), 'PBKDF2', false, ['deriveKey']),
  { name: 'AES-GCM', length: 256 }, false, [untuk])

/** Mengunci alamat penerima data, supaya boleh ada di file publik. Dipakai alat/kunci-alamat.mjs. */
export async function kunciAlamat(url, kunci) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const isi = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await kunciDari(kunci, 'encrypt'), new TextEncoder().encode(url))
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(isi)))
}

/** Tautan pendek: 10 huruf pembuka alamat, lalu kode HP. Selain itu dibaca sebagai tautan panjang. */
export async function bacaTautan(hash, asalLokal, terkunci) {
  const [, kunci, kode] = hash.match(/^#([a-z]{10})([a-z0-9]+)$/) ?? []
  if (!kunci) return bacaAktivasi(hash, asalLokal)
  try {
    const isi = Uint8Array.from(atob(terkunci), h => h.charCodeAt(0))
    const url = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: isi.slice(0, 12) }, await kunciDari(kunci, 'decrypt'), isi.slice(12))
    return { url: new TextDecoder().decode(url), kode }
  } catch {
    return null
  }
}

/** Menyusun produk menjadi kartu etalase: "X (dingin)" dan "X (hangat)" menjadi satu nama X dengan dua pilihan. */
export function etalase(produk) {
  const kartu = new Map()
  for (const p of produk) {
    const [, nama, suhu] = p.nama.match(/^(.*?)(?: \((dingin|hangat)\))?$/i)
    if (!kartu.has(nama)) kartu.set(nama, { nama, foto: null, pilihan: [] })
    const k = kartu.get(nama)
    if (!k.foto && p.barang !== 'CUP') k.foto = p.barang
    k.pilihan.push({ ...p, label: suhu ? suhu[0].toUpperCase() + suhu.slice(1).toLowerCase() : '' })
  }
  return [...kartu.values()]
}

export const jumlahAtauNol = teks => teks.trim() === '' ? 0 : periksaJumlah(teks.trim())

/** Barang yang tercatat tidak cukup untuk isi keranjang. Hanya untuk mengingatkan, tidak memblokir penjualan. */
export function stokKurang(catatanShift, keranjang) {
  const batal = new Set(catatanShift.filter(c => c.jenis === 'batal').map(c => c.data.idJual))
  const sisa = {}
  const ubah = (barang, n) => { sisa[barang] = (sisa[barang] ?? 0) + n }
  for (const c of catatanShift) {
    if (c.jenis === 'buka') for (const [b, n] of Object.entries(c.data.stok)) ubah(b, n)
    if (c.jenis === 'tambah') ubah(c.data.barang, c.data.jumlah)
    if (c.jenis === 'bonus' || c.jenis === 'rusak') ubah(c.data.barang, -c.data.jumlah)
    if (c.jenis === 'jual' && !batal.has(c.id)) for (const i of c.data.item) ubah(i.barang, -i.jumlah)
  }
  for (const i of keranjang) ubah(i.barang, -i.jumlah)
  return BARANG.map(b => b.id).filter(b => keranjang.some(i => i.barang === b) && sisa[b] < 0)
}

export const tulisUang = teks => teks.replace(/\D/g, '').replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+$)/g, '.')

export const bacaUang = teks => periksaJumlah(teks.replace(/\./g, ''))
