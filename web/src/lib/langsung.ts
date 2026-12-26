import { alamatServer, ambilKeadaan, GalatApi, type Keadaan } from './api.ts'

const JEDA_AWAL = 1_000
const JEDA_MAKS = 30_000
const STABIL = 10_000 // aliran yang bertahan selama ini membuat jeda kembali pendek
const BATAS_PERIKSA = 10_000

// Diacak antara setengah dan penuh, supaya layar tidak menyambung serempak.
function jedaUlang(gagal: number): number {
  const dasar = Math.min(JEDA_MAKS, JEDA_AWAL * 2 ** gagal)
  return dasar / 2 + (Math.random() * dasar) / 2
}

/** Versi lebih baru, atau versi sama yang perkiraannya dihitung lebih akhir. */
export function lebihBaru(baru: Keadaan, lama: Keadaan | null): boolean {
  if (!lama || baru.versi !== lama.versi) return !lama || baru.versi > lama.versi
  // Dibandingkan sebagai waktu: Go membuang nol di belakang pecahan detik.
  return Date.parse(baru.sekarang) > Date.parse(lama.sekarang)
}

export type KabarSambungan = 'tersambung' | 'menyambung' | 'berakhir' | 'tidak_ada'

/**
 * Mengikuti keadaan satu barbershop sampai fungsi yang dikembalikan dipanggil.
 * Diteruskan ke `terima`: versi yang lebih baru, atau versi yang sama dengan
 * `sekarang` lebih baru, karena perkiraan giliran dihitung ulang tiap diminta.
 * 'tidak_ada' berarti barbershop itu tidak dikenal sejak awal.
 */
export function sambung(
  kode: string,
  terima: (k: Keadaan) => void,
  kabar: (s: KabarSambungan) => void,
): () => void {
  let sumber: EventSource | null = null
  let pembatal: AbortController | undefined
  let tunda: ReturnType<typeof setTimeout> | undefined
  let putaran = 0 // naik tiap kali jeda; hasil dari putaran lama diabaikan
  let gagal = 0
  let terakhir: Keadaan | null = null // yang terakhir diteruskan
  let tersembunyi = document.visibilityState === 'hidden'
  let mati = false
  let kabarTerakhir = ''

  function lapor(s: KabarSambungan) {
    if (s === kabarTerakhir) return
    kabarTerakhir = s
    kabar(s)
  }

  function kirim(k: Keadaan) {
    if (!lebihBaru(k, terakhir)) return
    terakhir = k
    try {
      terima(k)
    } catch (e) {
      console.error(e) // galat tampilan tidak boleh menghentikan sambung ulang
    }
  }

  // Menutup aliran, permintaan, dan timer yang sedang berjalan.
  function jeda() {
    putaran++
    sumber?.close()
    sumber = null
    pembatal?.abort()
    clearTimeout(tunda)
  }

  function henti() {
    mati = true
    jeda()
    document.removeEventListener('visibilitychange', gantiTampak)
  }

  function buka() {
    let sejak = 0
    const ini = new EventSource(`${alamatServer()}/api/toko/${encodeURIComponent(kode)}/langsung`)
    sumber = ini
    ini.onmessage = (e) => {
      if (sumber !== ini) return
      let k: Keadaan
      try {
        k = JSON.parse(e.data)
      } catch {
        return
      }
      sejak ||= Date.now()
      lapor('tersambung')
      if (sumber === ini) kirim(k)
    }
    ini.onerror = () => {
      if (sumber !== ini) return
      if (sejak && Date.now() - sejak >= STABIL) gagal = 0
      jeda() // menutup aliran juga menghentikan sambung ulang bawaan EventSource
      lapor('menyambung')
      void periksa(true)
    }
  }

  // EventSource tidak memberi tahu status HTTP, jadi ditanyakan lewat GET. Itu
  // sekaligus mengambil keadaan terbaru sebelum aliran dibuka lagi.
  async function periksa(tunggu: boolean) {
    if (mati) return
    const ini = putaran
    const p = (pembatal = new AbortController())
    const batas = setTimeout(() => p.abort(), BATAS_PERIKSA)
    let k: Keadaan | undefined
    try {
      k = await ambilKeadaan(kode, p.signal)
    } catch (e) {
      if (ini === putaran && e instanceof GalatApi && (e.status === 410 || e.status === 404)) {
        henti()
        lapor(e.status === 404 && !terakhir ? 'tidak_ada' : 'berakhir')
        return
      }
    } finally {
      clearTimeout(batas)
    }
    if (ini !== putaran) return
    if (k) kirim(k)
    if (ini !== putaran) return // terima boleh memanggil henti
    if (tunggu) tunda = setTimeout(buka, jedaUlang(gagal++))
    else buka()
  }

  // Selama halaman tidak terlihat tidak ada sambungan, supaya server bisa tidur.
  function gantiTampak() {
    if (document.visibilityState === 'hidden') {
      tersembunyi = true
      jeda()
    } else if (tersembunyi) {
      tersembunyi = false
      gagal = 0
      lapor('menyambung')
      void periksa(false)
    }
  }

  document.addEventListener('visibilitychange', gantiTampak)
  lapor('menyambung')
  if (!mati && !tersembunyi) buka()
  return henti
}

const BATAS_COBA = 10_000
const JEDA_COBA = 2_000

/** Mengetuk /sehat sampai server yang tidur menjawab, paling lama `batasMs`. */
export async function bangunkan(batasMs = 120_000): Promise<boolean> {
  const akhir = Date.now() + batasMs
  const sisa = () => akhir - Date.now()
  while (sisa() > 0) {
    const pembatal = new AbortController()
    const batas = setTimeout(() => pembatal.abort(), Math.min(BATAS_COBA, sisa()))
    try {
      const jawaban = await fetch(`${alamatServer()}/sehat`, { cache: 'no-store', signal: pembatal.signal })
      if (jawaban.ok) return true
    } catch {
      // Belum bangun: coba lagi.
    } finally {
      clearTimeout(batas)
    }
    if (sisa() > 0) await new Promise((lanjut) => setTimeout(lanjut, Math.min(JEDA_COBA, sisa())))
  }
  return false
}
