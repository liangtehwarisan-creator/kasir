// Mengirim antrean ke Google Apps Script. Catatan baru dianggap terkirim setelah id-nya dikonfirmasi.
const BATAS = 50
const JEDA_ANTREAN = 30000
const JEDA_KABAR = 10 * 60000

export async function mintaKirim({ ambil = (...a) => fetch(...a), url, kode, catatan }) {
  const jawab = await ambil(url, {
    method: 'POST',
    // text/plain membuat browser tidak mengirim preflight, yang tidak didukung Apps Script.
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    // jamHp dibandingkan dengan jam server untuk menemukan HP yang jamnya salah.
    body: JSON.stringify({ kode, catatan, jamHp: new Date().toISOString() }),
    signal: AbortSignal.timeout(20000)
  })
  if (!jawab.ok) throw new Error('HTTP ' + jawab.status)
  return jawab.json()
}

/** Tautan baru di HP yang sudah aktif. Mengembalikan null bila boleh, atau kode alasannya. */
export async function periksaAktivasi({ lama, master, shift, antrean, coba }) {
  if (!lama || !master) return null
  let balasan
  try { balasan = await coba() } catch { return 'JARINGAN' }
  if (!balasan.ok) return balasan.galat
  return balasan.master.gerai.id !== master.gerai.id && (shift || antrean) ? 'GERAI_LAIN' : null
}

export function buatPengirim({ simpanan, ambil = (...a) => fetch(...a), url, kode, saatMaster, saatStatus }) {
  let berjalan = null, waktuAntrean, waktuKabar

  async function kirimSemua() {
    let galat = null
    try {
      for (;;) {
        const catatan = await simpanan.belumTerkirim(BATAS)
        const balasan = await mintaKirim({ ambil, url, kode, catatan })
        if (!balasan.ok) { galat = balasan.galat; break }
        const dikirim = new Set(catatan.map(c => c.id))
        const terkirim = balasan.diterima.filter(id => dikirim.has(id))
        await simpanan.tandaiTerkirim(terkirim, new Date())
        await saatMaster(balasan.master)
        const sisa = await simpanan.jumlahAntrean()
        saatStatus({ antrean: sisa, galat: null })
        if (!sisa || !terkirim.length) break
      }
    } catch {
      galat = 'JARINGAN'
    }
    saatStatus({ antrean: await simpanan.jumlahAntrean(), galat })
  }

  const kirimSekarang = () => (berjalan ??= kirimSemua().finally(() => { berjalan = null }))
  const kirimBilaAda = async () => { if (await simpanan.jumlahAntrean()) kirimSekarang() }

  return {
    kirimSekarang,
    mulai() {
      waktuAntrean = setInterval(kirimBilaAda, JEDA_ANTREAN)
      waktuKabar = setInterval(kirimSekarang, JEDA_KABAR)
      addEventListener('online', kirimSekarang)
      return kirimSekarang()
    },
    berhenti() {
      clearInterval(waktuAntrean)
      clearInterval(waktuKabar)
      removeEventListener('online', kirimSekarang)
    }
  }
}
