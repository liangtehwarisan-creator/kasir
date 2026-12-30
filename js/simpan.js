// Penyimpanan di HP. Catatan hanya ditambah; yang berubah hanya status kirimnya.
const HARI = 86400000

const hasil = minta => new Promise((ya, tidak) => {
  minta.onsuccess = () => ya(minta.result)
  minta.onerror = () => tidak(minta.error)
})

function bukaDb(nama) {
  const minta = indexedDB.open(nama, 1)
  minta.onupgradeneeded = () => {
    const catatan = minta.result.createObjectStore('catatan', { keyPath: 'no', autoIncrement: true })
    catatan.createIndex('id', 'isi.id', { unique: true })
    catatan.createIndex('shift', 'isi.shiftId')
    catatan.createIndex('jenis', 'isi.jenis')
    catatan.createIndex('antre', 'antre')
    catatan.createIndex('terkirim', 'terkirim')
    minta.result.createObjectStore('atur')
  }
  return hasil(minta)
}

export async function bukaSimpanan(nama = 'kasir') {
  const db = await bukaDb(nama)

  // Selesai hanya setelah transaksi benar-benar tersimpan.
  const transaksi = (toko, mode, kerja) => new Promise((ya, tidak) => {
    const tx = db.transaction(toko, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined)
    let nilai
    tx.oncomplete = () => ya(nilai)
    tx.onabort = tx.onerror = () => tidak(tx.error)
    kerja(tx.objectStore(toko)).then(n => { nilai = n }, galat => { try { tx.abort() } catch {} tidak(galat) })
  })
  const baca = kerja => transaksi('catatan', 'readonly', kerja)
  const tulis = kerja => transaksi('catatan', 'readwrite', kerja)

  const catatanShift = shiftId => baca(async t =>
    (await hasil(t.index('shift').getAll(shiftId))).map(b => b.isi))

  return {
    tambahCatatan: catatan => tulis(async t => { await hasil(t.add({ isi: catatan, antre: 1 })) }),
    belumTerkirim: (batas = 50) => baca(async t =>
      (await hasil(t.index('antre').getAll(1, batas))).map(b => b.isi)),
    jumlahAntrean: () => baca(t => hasil(t.index('antre').count(1))),
    tandaiTerkirim: (ids, waktu) => tulis(async t => {
      for (const id of ids) {
        const baris = await hasil(t.index('id').get(id))
        if (!baris) continue
        delete baris.antre
        baris.terkirim = waktu.getTime()
        await hasil(t.put(baris))
      }
    }),
    catatanShift,
    async shiftTerbuka() {
      const buka = (await baca(t => hasil(t.index('jenis').getAll('buka')))).at(-1)?.isi
      if (!buka) return null
      const sudahTutup = (await catatanShift(buka.shiftId)).some(c => c.jenis === 'tutup')
      return sudahTutup ? null : { shiftId: buka.shiftId, karyawan: buka.karyawan }
    },
    bersihkan: sekarang => tulis(async t => {
      const kunci = await hasil(t.index('terkirim').getAllKeys(IDBKeyRange.upperBound(sekarang.getTime() - 30 * HARI)))
      for (const k of kunci) await hasil(t.delete(k))
      return kunci.length
    }),
    ambil: kunci => transaksi('atur', 'readonly', t => hasil(t.get(kunci))),
    simpan: (kunci, nilai) => transaksi('atur', 'readwrite', async t => { await hasil(t.put(nilai, kunci)) }),
    tutup: () => db.close()
  }
}
