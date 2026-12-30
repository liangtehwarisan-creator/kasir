import { tulisUang } from './inti.js'

// Potongan tampilan. Semua teks lewat textContent, jadi nama atau alasan tidak pernah menjadi HTML.

export function el(tag, sifat = {}, ...anak) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(sifat)) {
    if (k === 'kelas') e.className = v
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k in e) e[k] = v
    else e.setAttribute(k, v)
  }
  e.append(...anak.flat().filter(a => a !== null && a !== undefined))
  return e
}

export const tombol = (teks, onclick, kelas = '') => el('button', { type: 'button', kelas, onclick }, teks)

const akar = () => document.getElementById('layar')
const kabar = el('div', { kelas: 'kabar', role: 'status' })

export function tulisKabar({ antrean, galat }) {
  kabar.className = 'kabar' + (galat === 'KODE_SALAH' ? ' galat' : antrean ? ' tunggu' : '')
  kabar.textContent = galat === 'KODE_SALAH' ? 'HP ini sudah tidak aktif. Hubungi pemilik.'
    : antrean ? `${antrean} belum terkirim` : '✓ Terkirim'
}

export function tampil(judul, kecil, tombolKanan, ...isi) {
  akar().replaceChildren(
    el('header', { kelas: 'kepala' }, el('div', { kelas: 'judul' }, judul, kecil ? el('small', {}, kecil) : null), kabar, tombolKanan), ...isi)
}

export const pesanPenuh = (judul, teks, ...lain) =>
  akar().replaceChildren(el('div', { kelas: 'tengah' }, el('h1', {}, judul), el('p', {}, teks), ...lain.filter(Boolean)))

/** Kotak di atas layar. Mengembalikan fungsi untuk menutupnya. */
export function kotak(...isi) {
  const tirai = el('div', { kelas: 'tirai' }, el('div', { kelas: 'kotak', role: 'dialog', ariaModal: 'true' }, ...isi))
  document.body.append(tirai)
  return () => tirai.remove()
}

export function isian(label, { sebaris = false, ...sifat } = {}) {
  const input = el('input', { autocomplete: 'off', ...sifat })
  input.addEventListener('input', () => input.classList.remove('salah'))
  return { input, wadah: el('label', { kelas: sebaris ? 'sebaris' : '' }, label, input) }
}

export const isianAngka = (label, sifat = {}) => isian(label, { type: 'text', inputMode: 'numeric', maxLength: 9, ...sifat })

/** Tombol "- 0 +". Mengembalikan fungsi untuk menulis ulang angkanya. */
export function langkah(nama, kurang, tambah) {
  const angka = el('output', {}, '0')
  const min = el('button', { type: 'button', ariaLabel: 'Kurangi ' + nama, onclick: kurang }, '−')
  return {
    wadah: el('div', { kelas: 'langkah' }, min, angka, el('button', { type: 'button', ariaLabel: 'Tambah ' + nama, onclick: tambah }, '+')),
    tulis(n) { angka.textContent = n; angka.className = n ? 'ada' : ''; min.disabled = !n }
  }
}

const foto = nama => el('img', { src: `foto/${nama}.webp`, alt: '', width: 40, height: 40 })

/** Satu baris barang: foto, nama, dan "- 0 +". Angkanya juga bisa diketik. */
export function barisBarang({ id, nama }) {
  const { input } = isianAngka(nama, { placeholder: '0', ariaLabel: nama })
  const geser = d => {
    input.value = String(Math.max(0, (Number(input.value) || 0) + d))
    input.classList.remove('salah')
  }
  const tombolGeser = (teks, d, kata) => el('button', { type: 'button', ariaLabel: kata + ' ' + nama, onclick: () => geser(d) }, teks)
  return { id, nama, input, wadah: el('div', { kelas: 'sebaris' }, foto(id), el('span', {}, nama),
    el('div', { kelas: 'langkah' }, tombolGeser('−', -1, 'Kurangi'), input, tombolGeser('+', 1, 'Tambah'))) }
}

/** Isian uang dalam satu baris; titik ribuan muncul sendiri. */
export function isianUang(label, awal = '') {
  const { input } = isianAngka(label, { maxLength: 11, placeholder: '0', value: tulisUang(awal), ariaLabel: label })
  input.addEventListener('input', () => { input.value = tulisUang(input.value) })
  return { input, wadah: el('label', { kelas: 'uang' }, el('span', {}, label), el('span', { kelas: 'rp' }, 'Rp', input)) }
}

/** Alasan tinggal ditekan. "Lainnya" membuka kotak ketik. */
export function pilihAlasan(daftar) {
  let nilai = ''
  const ketik = el('input', { type: 'text', maxLength: 200, autocomplete: 'off', ariaLabel: 'Tulis alasan', placeholder: 'Tulis alasannya', hidden: true })
  const semua = [...daftar, 'Lainnya'].map(a => tombol(a, () => {
    nilai = a
    ketik.hidden = a !== 'Lainnya'
    for (const t of semua) t.ariaPressed = String(t.textContent === a)
    wadah.classList.remove('salah')
    if (!ketik.hidden) ketik.focus()
  }))
  const wadah = el('div', { kelas: 'alasan' }, el('b', {}, 'Kenapa?'), semua, ketik)
  return { wadah, baca: () => (nilai === 'Lainnya' ? ketik.value : nilai).trim() }
}

const GAMBAR = {
  datang: 'M12 3v11m-4-4 4 4 4-4M4 14v6h16v-6',
  bonus: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C9 7 7 6 7 4.5S10 2 12 7c2-5 5-4 5-2.500S15 7 12 7',
  rusak: 'M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11M9 14a3 3 0 0 0 3 3',
  keluar: 'M3 7h18v10H3zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M6 12h.01M18 12h.01',
  riwayat: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  tutup: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2',
  berhasil: 'M4 12.500l5 5L20 6.500'
}

export function gambar(nama) {
  const buat = (tag, sifat) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const [k, v] of Object.entries(sifat)) e.setAttribute(k, v)
    return e
  }
  const s = buat('svg', { viewBox: '0 0 24 24', class: 'gambar', 'aria-hidden': 'true' })
  s.append(buat('path', { d: GAMBAR[nama] }))
  return s
}

/** Papan angka PIN di layar. Papan ketik laptop juga bisa dipakai. */
export function papanPin(saatMasuk, saatBerubah) {
  const input = el('input', { type: 'password', inputMode: 'none', maxLength: 6, autocomplete: 'off', ariaLabel: 'PIN', kelas: 'pin' })
  const isi = nilai => { input.value = nilai.slice(0, 6); input.classList.remove('salah'); input.focus(); saatBerubah() }
  input.addEventListener('input', () => isi(input.value.replace(/\D/g, '')))
  input.addEventListener('keydown', e => { if (e.key === 'Enter') saatMasuk() })
  const lihat = tombol('Lihat', () => {
    input.type = input.type === 'password' ? 'text' : 'password'
    lihat.textContent = input.type === 'password' ? 'Lihat' : 'Tutup'
  })
  return { input, wadah: el('div', { kelas: 'papan' }, input,
    ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(a => tombol(a, () => isi(input.value + a))),
    lihat, tombol('0', () => isi(input.value + '0')), tombol('Hapus', () => isi(input.value.slice(0, -1)))) }
}
