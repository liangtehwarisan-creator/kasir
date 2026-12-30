import { bukaSimpanan } from './simpan.js'
import { buatPengirim, mintaKirim, periksaAktivasi } from './kirim.js'
import { BARANG, tambahItem, kurangiItem, totalKeranjang, kembalian, idShift, tanggalWib, buatCatatan,
  rupiah, bisaDibatalkan, sekali, cekPin, bacaTautan, daftarGerai, geraiDariShift, etalase, jumlahAtauNol, stokKurang, bacaUang } from './inti.js'
import { ALAMAT_TERKUNCI } from './alamat.js'
import { el, tombol, tampil, tulisKabar, pesanPenuh, kotak, langkah, barisBarang, isianUang, pilihAlasan, gambar, papanPin } from './layar.js'

let simpanan, pengirim, master, shift, layarPilih, keranjang = []

const lokal = location.hostname === 'localhost' ? location.origin : null
const namaBarang = id => BARANG.find(b => b.id === id)?.nama ?? id
const namaProduk = id => master.produk.find(p => p.id === id)?.nama ?? id
const namaKaryawan = id => master.karyawan.find(k => k.id === id)?.nama ?? id
const cariGerai = id => daftarGerai(master).find(g => g.id === id) ?? { id, nama: id }
const geraiShift = () => cariGerai(geraiDariShift(shift.shiftId))
const jam = waktu => waktu.slice(11, 16)
const tanggalShift = () => shift.shiftId.match(/\d{4}-\d{2}-\d{2}/)[0]

async function catat(jenis, data, keShift = shift) {
  const c = buatCatatan({ gerai: geraiDariShift(keShift.shiftId), ...keShift, jenis, data })
  await simpanan.tambahCatatan(c)
  const antrean = await simpanan.jumlahAntrean()
  tulisKabar({ antrean, galat: null })
  pengirim.kirimSekarang()
  return c
}

// Kegagalan menyimpan tidak boleh lewat diam-diam: karyawan harus tahu catatannya belum ada.
const aman = kerja => sekali(async (...isi) => {
  try {
    await kerja(...isi)
  } catch (galat) {
    console.error(galat)
    const tutup = kotak(el('h2', {}, 'Belum tersimpan'),
      el('p', {}, 'Catatan ini gagal disimpan di HP. Coba sekali lagi. Kalau tetap gagal, catat di kertas dan hubungi pemilik.'),
      tombol('Mengerti', () => tutup(), 'utama'))
  }
})

/** Membaca isian angka; menandai yang kosong atau salah. Mengembalikan null bila ada yang salah. */
function bacaAngka(daftar, baca) {
  const nilai = daftar.map(({ input }) => {
    const n = baca(input.value.trim())
    input.classList.toggle('salah', n === null)
    return n
  })
  const salah = nilai.indexOf(null)
  if (salah < 0) return nilai
  daftar[salah].input.focus()
  return null
}

// ---------- Buka gerai ----------

function layarBuka() {
  if (!master.karyawan.length) {
    return pesanPenuh('Belum ada karyawan', 'Pemilik perlu mengisi lembar Karyawan, lalu HP ini disambungkan ke internet.',
      tombol('Coba lagi', muatUlangMaster, 'utama'))
  }
  const gerai = daftarGerai(master)
  if (gerai.length === 1) return layarKaryawan(gerai[0])
  const isi = el('div', { kelas: 'isi' }, gerai.map(g => tombol(g.nama, () => layarKaryawan(g), 'nama')))
  layarPilih = isi
  tampil('Gerai mana?', 'Pilih tempat jualan hari ini', null, isi)
}

function layarKaryawan(g) {
  const isi = el('div', { kelas: 'isi' }, master.karyawan.map(k => tombol(k.nama, () => layarPin(g, k), 'nama')))
  layarPilih = isi
  tampil('Siapa bertugas?', g.nama, daftarGerai(master).length > 1 ? tombol('Kembali', layarBuka) : null, isi)
}

/** Data baru dari pemilik langsung terlihat, selama karyawan masih di layar pilihan. */
async function terimaMaster(baru) {
  const beda = JSON.stringify(baru) !== JSON.stringify(master)
  master = baru
  await simpanan.simpan('master', baru)
  if (beda && layarPilih?.isConnected) layarBuka()
}

function layarPin(g, k) {
  const pesan = el('p', { kelas: 'pesan tengahkan', role: 'alert' }, 'Masukkan PIN')
  const masuk = aman(async () => {
    if (await cekPin(pin.input.value, k)) return layarStokAwal(g, k)
    pesan.textContent = pin.input.value.length < 4 ? 'PIN terdiri dari 4 sampai 6 angka.' : `PIN salah untuk ${k.nama}. Coba lagi.`
    pin.input.value = ''
    pin.input.focus()
    pin.input.classList.add('salah')
  })
  // PIN yang benar langsung masuk tanpa menekan tombol lagi.
  const pin = papanPin(masuk, async () => {
    const isi = pin.input.value
    if (isi.length >= 4 && await cekPin(isi, k) && pin.input.isConnected && pin.input.value === isi) layarStokAwal(g, k)
  })
  tampil(k.nama, g.nama, tombol('Kembali', () => layarKaryawan(g)),
    el('div', { kelas: 'isi' }, pesan, pin.wadah), el('div', { kelas: 'kaki' }, tombol('Masuk', masuk, 'utama')))
  pin.input.focus()
}

/** Layar hitung stok dan uang, dipakai saat buka dan tutup. */
function layarHitung({ judul, gerai, kembali, labelUang, uangAwal, tombolSimpan, catatanAkhir, simpan }) {
  const stok = BARANG.map(barisBarang)
  const uang = isianUang(labelUang, uangAwal)
  const pesan = el('p', { kelas: 'pesan', role: 'alert' })
  tampil(judul, gerai, kembali,
    el('div', { kelas: 'isi rapat' }, uang.wadah, stok.map(s => s.wadah)),
    el('div', { kelas: 'kaki' }, pesan, tombol('Lanjut', () => {
      const nilaiUang = bacaAngka([uang], bacaUang)
      if (!nilaiUang) { pesan.textContent = 'Isi uang di laci dulu.'; return }
      const jumlah = bacaAngka(stok, jumlahAtauNol)
      if (!jumlah) { pesan.textContent = 'Kotak merah harus angka.'; return }
      pesan.textContent = ''
      const tutup = kotak(el('h2', {}, 'Sudah benar?'),
        el('p', { kelas: 'besar' }, gerai),
        el('div', { kelas: 'nota' },
          el('div', { kelas: 'baris' }, el('span', {}, labelUang), el('b', {}, rupiah(nilaiUang[0]))),
          BARANG.map((b, i) => el('div', { kelas: 'baris' + (jumlah[i] ? '' : ' nol') }, el('span', {}, b.nama), el('b', {}, String(jumlah[i]))))),
        catatanAkhir ? el('p', { kelas: 'kecil' }, catatanAkhir) : null,
        el('div', { kelas: 'kisi' }, tombol('Ubah', () => tutup()), tombol(tombolSimpan, aman(async () => {
          await simpan(Object.fromEntries(BARANG.map((b, i) => [b.id, jumlah[i]])), nilaiUang[0])
          tutup()
          keranjang = []
          if (shift) layarJual()
          else layarSelesai()
        }), 'utama')))
    }, 'utama')))
}

const layarStokAwal = (g, k) => layarHitung({
  judul: 'Hitung sebelum jualan', gerai: g.nama, kembali: tombol('Kembali', () => layarKaryawan(g)),
  labelUang: 'Uang kembalian awal', uangAwal: String(g.modal ?? 150000), tombolSimpan: 'Mulai jualan',
  async simpan(stok, modal) {
    const kini = new Date()
    // Jam buka menjadi nomor urut, jadi tetap unik walau data HP pernah dihapus.
    const jamBuka = new Date(kini.getTime() + 7 * 3600000).toISOString().slice(11, 16).replace(':', '')
    const baru = { shiftId: idShift(g.id, kini, jamBuka), karyawan: k.id }
    await catat('buka', { stok, modal }, baru)
    shift = baru
  }
})

// ---------- Jualan ----------

function layarJual() {
  // Shift kemarin yang lupa ditutup tidak boleh menerima penjualan hari ini.
  const jamKini = new Date(Date.now() + 7 * 3600000).getUTCHours()
  if (tanggalShift() < tanggalWib(new Date()) && jamKini >= 5) {
    return pesanPenuh('Shift belum ditutup', `Shift tanggal ${tanggalShift().split('-').reverse().join('/')} (${namaKaryawan(shift.karyawan)}) belum ditutup. Tutup dulu sebelum mulai jualan hari ini.`,
      tombol('Tutup shift itu', layarTutup, 'utama'))
  }
  const semua = []
  const total = el('div', { kelas: 'total' })
  const bayar = [tombol('TUNAI', () => periksaStok(bayarTunai), 'utama'), tombol('QRIS', () => periksaStok(bayarQris), 'utama')]
  const jumlah = id => keranjang.find(i => i.produk === id)?.jumlah ?? 0
  const segarkan = () => {
    for (const [id, l] of semua) l.tulis(jumlah(id))
    const n = keranjang.reduce((j, i) => j + i.jumlah, 0)
    total.replaceChildren(...n ? [el('span', {}, `${n} minuman`), el('b', {}, rupiah(totalKeranjang(keranjang)))]
      : [el('span', {}, 'Tekan + pada minuman yang dibeli')])
    for (const b of bayar) b.disabled = !n
  }
  tampil(geraiShift().nama, namaKaryawan(shift.karyawan), tombol('MENU', layarMenu),
    el('div', { kelas: 'etalase' }, etalase(master.produk).map(k => el('div', { kelas: 'kartu' },
      k.foto ? el('img', { src: `foto/${k.foto}.webp`, alt: '', width: 64, height: 64 }) : null,
      el('div', { kelas: 'keterangan' }, el('b', {}, k.nama), el('small', {}, rupiah(k.pilihan[0].harga))),
      el('div', { kelas: 'pilihan' }, k.pilihan.map(p => {
        const l = langkah(p.nama,
          () => { keranjang = kurangiItem(keranjang, p.id); segarkan() },
          () => { keranjang = tambahItem(keranjang, p); segarkan() })
        semua.push([p.id, l])
        return el('div', { kelas: 'suhu ' + p.label.toLowerCase() }, p.label ? el('span', {}, p.label) : null, l.wadah)
      }))))),
    el('div', { kelas: 'kaki dua' }, total, bayar))
  segarkan()
}

async function simpanJual(bayar, diterima) {
  await catat('jual', { item: keranjang, bayar, total: totalKeranjang(keranjang), diterima })
  keranjang = []
}

/** Penjualan tidak diblokir: pembeli sudah di depan gerai, dan pemilik melihatnya di Ringkasan. */
const periksaStok = sekali(async lanjut => {
  const kurang = stokKurang(await simpanan.catatanShift(shift.shiftId), keranjang)
  if (!kurang.length) return lanjut()
  const tutup = kotak(el('h2', {}, 'Stok tercatat habis'),
    el('p', {}, el('b', {}, kurang.map(namaBarang).join(', '))),
    el('p', {}, 'Barangnya ada? Catat dulu jumlahnya.'),
    tombol('Catat barang', () => { tutup(); layarBarang('tambah', kurang) }, 'utama'),
    el('div', { kelas: 'kisi' }, tombol('Batal', () => tutup()), tombol('Tetap jual', () => { tutup(); lanjut() })),
    el('p', { kelas: 'kecil' }, 'Penjualan tanpa stok akan terlihat oleh pemilik.'))
})

const isiKeranjang = () => el('p', { kelas: 'kecil' }, keranjang.map(i => `${i.jumlah}x ${namaProduk(i.produk)}`).join(', '))

function layarBerhasil(judul, uang) {
  pesanPenuh(judul, '', el('p', { kelas: 'besar' }, rupiah(uang)), tombol('Selesai', layarJual, 'utama'))
  document.querySelector('.tengah').prepend(gambar('berhasil'))
}

function bayarTunai() {
  const total = totalKeranjang(keranjang)
  const lain = isianUang('Uang pembeli')
  const pesan = el('p', { kelas: 'pesan', role: 'alert' })
  const terima = aman(async uang => {
    const kembali = kembalian(total, uang)
    if (kembali === null) { lain.input.classList.add('salah'); pesan.textContent = 'Uangnya kurang.'; return }
    await simpanJual('TUNAI', uang)
    if (kembali) layarBerhasil('Kembalian', kembali)
    else layarBerhasil('Uang pas', uang)
  })
  const ketik = el('div', { kelas: 'isi-lain', hidden: true }, lain.wadah, pesan, tombol('Simpan', () => {
    const n = bacaAngka([lain], bacaUang)
    if (n) terima(n[0])
    else pesan.textContent = 'Isi uang dari pembeli.'
  }, 'utama'))
  tampil('Tunai', null, tombol('Kembali', layarJual),
    el('div', { kelas: 'isi' }, el('p', { kelas: 'besar' }, rupiah(total)), isiKeranjang(), el('b', {}, 'Uang dari pembeli?'),
      el('div', { kelas: 'kisi pecahan' }, tombol('Uang pas', () => terima(total), 'pas'),
        [20000, 50000, 100000].filter(u => u > total).map(u => tombol(rupiah(u), () => terima(u), 'uang-' + u)),
        tombol('Uang lain', () => { ketik.hidden = false; lain.input.focus() })),
      ketik))
}

function bayarQris() {
  const total = totalKeranjang(keranjang)
  tampil('QRIS', null, tombol('Kembali', layarJual),
    el('div', { kelas: 'isi qris' }, el('p', { kelas: 'besar' }, rupiah(total)), isiKeranjang(),
      el('img', { src: 'foto/qris.png', alt: 'QRIS LIANG TEH WARIS MINUMAN', width: 734, height: 734 }),
      el('p', {}, 'Lihat HP pembeli. Harus tertulis ', el('b', {}, 'berhasil'), ', ', el('b', {}, rupiah(total)), ', ke ', el('b', {}, 'LIANG TEH WARIS MINUMAN'), '.')),
    el('div', { kelas: 'kaki' }, tombol('Sudah berhasil', aman(async () => {
      await simpanJual('QRIS', total)
      layarBerhasil('QRIS berhasil', total)
    }), 'utama')))
}

// ---------- Menu ----------

const MENU = {
  tambah: { gambar: 'datang', judul: 'Barang datang' },
  bonus: { gambar: 'bonus', judul: 'Bonus', alasan: ['Beli banyak', 'Pelanggan tetap', 'Promo'] },
  rusak: { gambar: 'rusak', judul: 'Rusak / tumpah', alasan: ['Tumpah', 'Bocor', 'Basi'] }
}

function layarMenu() {
  const petak = (nama, judul, buka, kelas = '') => el('button', { type: 'button', kelas: 'petak ' + kelas, onclick: buka }, gambar(nama), judul)
  tampil('Menu', namaKaryawan(shift.karyawan), tombol('Kembali', layarJual), el('div', { kelas: 'isi' }, el('div', { kelas: 'kisi' },
    Object.entries(MENU).map(([jenis, m]) => petak(m.gambar, m.judul, () => layarBarang(jenis))),
    petak('keluar', 'Uang keluar', layarKeluar),
    petak('riwayat', 'Riwayat jual', layarRiwayat),
    petak('tutup', 'Tutup kasir', layarTutup, 'utama'))))
}

/** Mengembalikan alasan, atau null sambil menandai bila belum dipilih. */
function bacaAlasan(alasan, pesan) {
  const isi = alasan.baca()
  if (isi) return isi
  alasan.wadah.classList.add('salah')
  alasan.wadah.addEventListener('click', () => { pesan.textContent = '' }, { once: true })
  pesan.textContent = 'Pilih alasannya dulu.'
  alasan.wadah.scrollIntoView({ block: 'end' })
  return null
}

function tersimpan(teks) {
  const tutup = kotak(gambar('berhasil'), el('h2', {}, 'Tersimpan'), el('p', {}, teks), tombol('Selesai', () => { tutup(); layarJual() }, 'utama'))
}

function layarBarang(jenis, disorot = []) {
  const { judul, alasan: daftarAlasan } = MENU[jenis]
  const barang = BARANG.map(barisBarang)
  for (const b of barang) b.wadah.classList.toggle('disorot', disorot.includes(b.id))
  const alasan = daftarAlasan ? pilihAlasan(daftarAlasan) : null
  const pesan = el('p', { kelas: 'pesan', role: 'alert' })
  tampil(judul, jenis === 'tambah' ? 'Hitung dulu barangnya' : 'Menunggu izin pemilik', tombol('Kembali', layarMenu),
    el('div', { kelas: 'isi rapat' }, barang.map(b => b.wadah), alasan?.wadah),
    el('div', { kelas: 'kaki' }, pesan, tombol('Simpan', aman(async () => {
      const n = bacaAngka(barang, jumlahAtauNol)
      if (!n) { pesan.textContent = 'Kotak merah harus angka.'; return }
      if (!n.some(Boolean)) { pesan.textContent = 'Tekan + pada barangnya dulu.'; return }
      const isiAlasan = alasan && bacaAlasan(alasan, pesan)
      if (alasan && !isiAlasan) return
      const teks = []
      for (const [i, b] of barang.entries()) {
        if (!n[i]) continue
        await catat(jenis, { barang: b.id, jumlah: n[i], ...alasan && { alasan: isiAlasan } })
        // Dikosongkan begitu tersimpan, supaya mengulang setelah gagal tidak mencatat dua kali.
        b.input.value = ''
        teks.push(`${n[i]} ${b.nama}`)
      }
      tersimpan(`${judul}: ${teks.join(', ')}`)
    }), 'utama')))
}

function layarKeluar() {
  const nominal = isianUang('Jumlah uang')
  const alasan = pilihAlasan(['Es batu', 'Plastik', 'Uang sampah', 'Parkir'])
  const pesan = el('p', { kelas: 'pesan', role: 'alert' })
  tampil('Uang keluar', 'Menunggu izin pemilik', tombol('Kembali', layarMenu),
    el('div', { kelas: 'isi rapat' }, nominal.wadah, alasan.wadah),
    el('div', { kelas: 'kaki' }, pesan, tombol('Simpan', aman(async () => {
      const n = bacaAngka([nominal], bacaUang)
      if (!n || !n[0]) { nominal.input.classList.add('salah'); pesan.textContent = 'Isi jumlah uangnya.'; return }
      const isiAlasan = bacaAlasan(alasan, pesan)
      if (!isiAlasan) return
      await catat('keluar', { nominal: n[0], alasan: isiAlasan })
      tersimpan(`Uang keluar ${rupiah(n[0])}, ${isiAlasan}`)
    }), 'utama')))
}

async function layarRiwayat() {
  const semua = await simpanan.catatanShift(shift.shiftId)
  const jual = semua.filter(c => c.jenis === 'jual').reverse()
  tampil('Riwayat jual', null, tombol('Kembali', layarMenu), el('div', { kelas: 'isi rapat' },
    jual.length ? jual.map(c => el('div', { kelas: 'riwayat' },
      el('div', {}, el('b', {}, `${jam(c.waktu)}  ${rupiah(c.data.total)} ${c.data.bayar}`),
        el('p', {}, c.data.item.map(i => `${i.jumlah}x ${namaProduk(i.produk)}`).join(', '))),
      bisaDibatalkan(semua, c.id) ? tombol('Batalkan', () => tanyaBatal(c)) : el('i', {}, 'Dibatalkan')
    )) : el('p', {}, 'Belum ada penjualan.')))
}

function tanyaBatal(c) {
  const alasan = pilihAlasan(['Salah tekan', 'Pembeli batal', 'Salah cara bayar'])
  const pesan = el('p', { kelas: 'pesan', role: 'alert' })
  const tutup = kotak(el('h2', {}, `Batalkan ${rupiah(c.data.total)} jam ${jam(c.waktu)}?`), alasan.wadah, pesan,
    el('div', { kelas: 'kisi' }, tombol('Tidak jadi', () => tutup()), tombol('Batalkan', aman(async () => {
      const isiAlasan = bacaAlasan(alasan, pesan)
      if (!isiAlasan) return
      if (bisaDibatalkan(await simpanan.catatanShift(shift.shiftId), c.id)) await catat('batal', { idJual: c.id, alasan: isiAlasan })
      tutup()
      tersimpan('Penjualan dibatalkan.')
    }), 'utama')))
}

// ---------- Tutup gerai ----------

const layarTutup = () => layarHitung({
  judul: 'Hitung untuk tutup', gerai: geraiShift().nama, kembali: tombol('Kembali', layarJual),
  labelUang: 'Semua uang di laci', tombolSimpan: 'Tutup kasir', catatanAkhir: 'Setelah ditutup, tidak bisa diubah.',
  async simpan(stok, tunai) {
    await catat('tutup', { stok, tunai })
    shift = null
  }
})

function layarSelesai() {
  const status = el('p', { kelas: 'besar', role: 'status' })
  const petunjuk = el('p')
  pesanPenuh('Kasir sudah ditutup', '', status, petunjuk, tombol('Buka kasir', () => { layarBuka() }))
  const periksa = async () => {
    if (!status.isConnected) return
    const n = await simpanan.jumlahAntrean()
    status.textContent = n ? 'Jangan tutup dulu' : 'Semua data terkirim'
    petunjuk.textContent = n ? `${n} catatan sedang dikirim. Pastikan internet menyala.` : 'Aplikasi boleh ditutup.'
    if (n) setTimeout(periksa, 1500)
  }
  periksa()
}

// ---------- Mulai ----------

async function muatUlangMaster() {
  await pengirim.kirimSekarang()
  if (!master) return pesanPenuh('Belum tersambung', 'HP ini perlu internet untuk pertama kali. Sambungkan, lalu coba lagi.', tombol('Coba lagi', muatUlangMaster, 'utama'))
  if (!shift) layarBuka()
}

const tanya = (judul, teks, ya, tidak) => new Promise(jawab => pesanPenuh(judul, teks,
  tombol(ya, () => jawab(true), 'utama'), tidak ? tombol(tidak, () => jawab(false)) : null))

/** Mengembalikan true bila tautan baru dipakai. */
async function gantiAktivasi(baru, lama) {
  if (lama && lama.url === baru.url && lama.kode === baru.kode) return false
  if (lama && master && !await tanya('Ganti aktivasi?', 'HP ini sudah aktif. Lanjutkan hanya kalau diminta pemilik.', 'Ganti', 'Tidak jadi')) return false
  const dipakai = [...new Set((await simpanan.belumTerkirim(1e6)).map(c => c.gerai).concat(shift ? geraiDariShift(shift.shiftId) : []))]
  const alasan = await periksaAktivasi({
    lama, master, dipakai, coba: () => mintaKirim({ ...baru, catatan: [] })
  })
  if (alasan) {
    await tanya('Aktivasi belum diganti', {
      GERAI_LAIN: `HP ini masih menyimpan data ${dipakai.map(id => cariGerai(id).nama).join(', ')}. Tutup shift dan tunggu sampai semua terkirim, lalu buka tautannya lagi.`,
      JARINGAN: 'Perlu internet untuk mengganti aktivasi. Sambungkan, lalu buka tautannya lagi.'
    }[alasan] ?? 'Tautan ini sudah tidak berlaku. Minta tautan baru ke pemilik.', 'Mengerti')
    return false
  }
  await simpanan.simpan('aktif', baru)
  await navigator.storage?.persist?.()
  return true
}

async function mulai() {
  simpanan = await bukaSimpanan()
  await simpanan.bersihkan(new Date())
  const tautan = await bacaTautan(location.hash, lokal, ALAMAT_TERKUNCI)
  if (location.hash) history.replaceState(null, '', location.pathname)
  master = await simpanan.ambil('master')
  shift = await simpanan.shiftTerbuka()
  const baru = tautan !== null && await gantiAktivasi(tautan, await simpanan.ambil('aktif'))

  const aktif = await simpanan.ambil('aktif')
  if (!aktif) return pesanPenuh('Kasir Liang Teh', 'HP ini belum diaktifkan. Hubungi pemilik.')
  pengirim = buatPengirim({
    simpanan, ...aktif, saatStatus: tulisKabar,
    geraiKini: () => shift ? geraiDariShift(shift.shiftId) : null, saatMaster: terimaMaster
  })
  tulisKabar({ antrean: await simpanan.jumlahAntrean(), galat: null })
  if (baru || !master) {
    pesanPenuh('Kasir Liang Teh', 'Mengambil data...')
    pengirim.mulai()
    await muatUlangMaster()
    if (shift && master) layarJual()
    return
  }
  pengirim.mulai()
  if (shift) layarJual()
  else layarBuka()
}

async function pasangOffline() {
  if (!('serviceWorker' in navigator)) return
  const r = await navigator.serviceWorker.register('sw.js')
  // Versi baru dipakai hanya di antara shift, supaya layar tidak berubah saat jualan.
  const gunakan = async () => { if (!shift && !await simpanan.shiftTerbuka()) r.waiting?.postMessage('PAKAI') }
  r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', gunakan))
  await gunakan()
}

// Mode offline yang gagal dipasang tidak boleh menghentikan kasir; dicoba lagi sampai berhasil.
const cobaOffline = () => pasangOffline().catch(galat => {
  console.warn('Mode offline belum terpasang', galat)
  setTimeout(cobaOffline, 30000)
})

mulai().then(() => { cobaOffline() }).catch(galat => {
  console.error(galat)
  pesanPenuh('Kasir tidak bisa dibuka', 'Tutup aplikasi lalu buka lagi. Kalau tetap begini, hubungi pemilik.')
})
