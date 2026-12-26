import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Keadaan } from './api.ts'
import { bangunkan, sambung } from './langsung.ts'

const SEKARANG = '2026-12-26T01:00:00Z'

class SumberPalsu {
  static semua: SumberPalsu[] = []
  static get hidup() {
    return SumberPalsu.semua.filter((s) => !s.ditutup)
  }
  onmessage: ((e: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  ditutup = false
  url: string
  constructor(url: string) {
    this.url = url
    SumberPalsu.semua.push(this)
  }
  close() {
    this.ditutup = true
  }
  kirim(versi: number, sekarang = SEKARANG) {
    this.onmessage?.({ data: JSON.stringify({ versi, sekarang }) })
  }
  putus() {
    this.onerror?.()
  }
}

const terakhir = () => SumberPalsu.semua.at(-1)!
const dokumen = Object.assign(new EventTarget(), { visibilityState: 'visible' })
function tampak(v: 'visible' | 'hidden') {
  dokumen.visibilityState = v
  dokumen.dispatchEvent(new Event('visibilitychange'))
}

const ambil = vi.fn<(url: string, pilihan?: RequestInit) => Promise<Response>>()
const keadaan =
  (versi: number, sekarang = SEKARANG) =>
  async () =>
    new Response(JSON.stringify({ versi, sekarang }))
const galat = (status: number) => async () => new Response('{}', { status })
const putusJaringan = async (): Promise<Response> => {
  throw new TypeError('Failed to fetch')
}
// Tidak pernah menjawab, tetapi bisa dibatalkan seperti fetch asli.
const menggantung = (_: string, p?: RequestInit) =>
  new Promise<Response>((_, tolak) => p?.signal?.addEventListener('abort', () => tolak(new Error('batal'))))

const maju = (ms: number) => vi.advanceTimersByTimeAsync(ms)

let versi: number[]
let waktu: string[]
let kabar: string[]
const mulai = () =>
  sambung(
    'abcd1234',
    (k: Keadaan) => {
      versi.push(k.versi)
      waktu.push(k.sekarang)
    },
    (s) => kabar.push(s),
  )

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(Math, 'random').mockReturnValue(0.999999)
  vi.stubGlobal('EventSource', SumberPalsu)
  vi.stubGlobal('document', dokumen)
  vi.stubGlobal('fetch', ambil)
  vi.stubEnv('VITE_API', 'https://server.contoh')
  dokumen.visibilityState = 'visible'
  SumberPalsu.semua = []
  ambil.mockReset().mockImplementation(keadaan(1))
  versi = []
  waktu = []
  kabar = []
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('sambung', () => {
  test('membuka satu aliran dan meneruskan keadaan', () => {
    const henti = mulai()
    expect(SumberPalsu.semua).toHaveLength(1)
    expect(terakhir().url).toBe('https://server.contoh/api/toko/abcd1234/langsung')
    expect(kabar).toEqual(['menyambung'])
    terakhir().kirim(1)
    expect(versi).toEqual([1])
    expect(kabar).toEqual(['menyambung', 'tersambung'])
    henti()
  })

  test('mengabaikan versi yang lebih lama, juga yang sama dengan sekarang yang sama', () => {
    const henti = mulai()
    for (const v of [5, 4, 5, 6]) terakhir().kirim(v)
    expect(versi).toEqual([5, 6])
    henti()
  })

  test('tersembunyi 20 menit: versi sama dengan sekarang lebih baru diteruskan', async () => {
    const henti = mulai()
    terakhir().kirim(3, '2026-12-26T01:00:00Z')
    tampak('hidden')
    await maju(20 * 60_000)
    ambil.mockImplementation(keadaan(3, '2026-12-26T01:20:00Z'))
    tampak('visible')
    await maju(0)
    expect(versi).toEqual([3, 3])
    expect(waktu).toEqual(['2026-12-26T01:00:00Z', '2026-12-26T01:20:00Z'])
    henti()
  })

  test.each([
    ['versi sama, sekarang lebih lama', 3, '2026-12-26T00:59:59Z'],
    ['versi sama, sekarang sama', 3, '2026-12-26T01:00:00Z'],
    ['versi lebih rendah, sekarang lebih baru', 2, '2026-12-26T02:00:00Z'],
  ])('ditolak: %s', (_, v, sekarang) => {
    const henti = mulai()
    terakhir().kirim(3, '2026-12-26T01:00:00Z')
    terakhir().kirim(v, sekarang)
    expect(versi).toEqual([3])
    henti()
  })

  // Go membuang nol di belakang pecahan detik, jadi urutan teks bisa terbalik.
  test.each([
    ['2026-12-26T01:00:00Z', '2026-12-26T01:00:00.5Z'],
    ['2026-12-26T01:00:00.1Z', '2026-12-26T01:00:00.12Z'],
  ])('sekarang dibandingkan sebagai waktu: %s lalu %s', (lama, baru) => {
    const henti = mulai()
    terakhir().kirim(3, lama)
    terakhir().kirim(3, baru)
    terakhir().kirim(3, lama)
    expect(waktu).toEqual([lama, baru])
    henti()
  })

  test('putus biasa: menyambung cepat dengan keadaan baru, tanpa aliran ganda', async () => {
    const henti = mulai()
    terakhir().kirim(1)
    await maju(15 * 60_000)
    ambil.mockImplementation(keadaan(2))
    const lama = terakhir()
    lama.putus()
    lama.putus() // galat susulan dari aliran lama diabaikan
    expect(lama.ditutup).toBe(true)
    expect(kabar.at(-1)).toBe('menyambung')
    await maju(1_000)
    expect(ambil).toHaveBeenCalledTimes(1)
    expect(ambil.mock.calls[0][0]).toBe('https://server.contoh/api/toko/abcd1234')
    expect(versi).toEqual([1, 2])
    expect(SumberPalsu.semua).toHaveLength(2)
    expect(SumberPalsu.hidup).toHaveLength(1)
    terakhir().kirim(2)
    expect(versi).toEqual([1, 2])
    expect(kabar.at(-1)).toBe('tersambung')
    henti()
  })

  // 404 tanpa keadaan sebelumnya berarti alamatnya salah; selebihnya demonya dihapus.
  test.each([
    [410, false, 'berakhir'],
    [410, true, 'berakhir'],
    [404, false, 'tidak_ada'],
    [404, true, 'berakhir'],
  ])('%d, pernah tersambung %s: %s dan berhenti untuk selamanya', async (status, pernah, akhir) => {
    ambil.mockImplementation(galat(status))
    const henti = mulai()
    if (pernah) terakhir().kirim(1)
    terakhir().putus()
    await maju(10 * 60_000)
    tampak('hidden')
    tampak('visible')
    await maju(10 * 60_000)
    expect(kabar.at(-1)).toBe(akhir)
    expect(SumberPalsu.semua).toHaveLength(1)
    expect(ambil).toHaveBeenCalledTimes(1)
    henti()
  })

  test('410 saat halaman terlihat lagi: berakhir, tanpa aliran baru', async () => {
    const henti = mulai()
    terakhir().kirim(1)
    tampak('hidden')
    ambil.mockImplementation(galat(410))
    tampak('visible')
    await maju(10 * 60_000)
    expect(kabar.at(-1)).toBe('berakhir')
    expect(SumberPalsu.semua).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
    henti()
  })

  test('galat di dalam terima tidak menghentikan sambung ulang', async () => {
    const catat = vi.spyOn(console, 'error').mockImplementation(() => {})
    const henti = sambung(
      'abcd1234',
      () => {
        throw new Error('rusak')
      },
      () => {},
    )
    terakhir().putus()
    await maju(1_000)
    expect(SumberPalsu.hidup).toHaveLength(1)
    expect(catat).toHaveBeenCalled()
    henti()
  })

  test.each([
    ['429 pada aliran', keadaan(1)],
    ['500', galat(500)],
    ['502', galat(502)],
    ['jaringan putus', putusJaringan],
  ])('%s: terus mencoba, jedanya membesar sampai 30 detik', async (_, jawaban) => {
    ambil.mockImplementation(jawaban)
    const henti = mulai()
    for (const jeda of [1, 2, 4, 8, 16, 30, 30]) {
      const banyak = SumberPalsu.semua.length
      terakhir().putus()
      await maju(jeda * 1000 - 100)
      expect(SumberPalsu.semua).toHaveLength(banyak)
      await maju(100)
      expect(SumberPalsu.semua).toHaveLength(banyak + 1)
      expect(SumberPalsu.hidup).toHaveLength(1)
    }
    expect(kabar).not.toContain('berakhir')
    henti()
  })

  test('jeda diacak antara setengah dan penuh', async () => {
    vi.mocked(Math.random).mockReturnValue(0)
    const henti = mulai()
    terakhir().putus()
    await maju(500)
    expect(SumberPalsu.semua).toHaveLength(2)
    henti()
  })

  test('jeda kembali pendek setelah aliran bertahan, tidak setelah satu pesan saja', async () => {
    const henti = mulai()
    for (const jeda of [1, 2, 4]) {
      terakhir().kirim(1)
      terakhir().putus()
      await maju(jeda * 1000)
    }
    expect(SumberPalsu.semua).toHaveLength(4)
    terakhir().kirim(1)
    await maju(60_000)
    terakhir().putus()
    await maju(1_000)
    expect(SumberPalsu.semua).toHaveLength(5)
    henti()
  })

  test('pemeriksaan yang menggantung dibatalkan lalu dicoba lagi', async () => {
    ambil.mockImplementation(menggantung)
    const henti = mulai()
    terakhir().putus()
    await maju(11_000)
    expect(SumberPalsu.hidup).toHaveLength(1)
    expect(SumberPalsu.semua).toHaveLength(2)
    henti()
  })

  test('tidak terlihat: tanpa sambungan dan tanpa timer; terlihat: GET terbaru lalu sambung', async () => {
    const henti = mulai()
    terakhir().kirim(1)
    tampak('hidden')
    expect(SumberPalsu.hidup).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
    await maju(60 * 60_000)
    expect(ambil).not.toHaveBeenCalled()

    ambil.mockImplementation(keadaan(7))
    tampak('visible')
    await maju(0)
    expect(ambil).toHaveBeenCalledTimes(1)
    expect(versi).toEqual([1, 7])
    expect(SumberPalsu.semua).toHaveLength(2)
    expect(SumberPalsu.hidup).toHaveLength(1)
    tampak('visible')
    await maju(0)
    expect(SumberPalsu.semua).toHaveLength(2)
    henti()
  })

  test('disembunyikan saat menunggu coba ulang atau saat GET berjalan', async () => {
    const henti = mulai()
    terakhir().putus()
    await maju(0)
    tampak('hidden')
    expect(vi.getTimerCount()).toBe(0)

    ambil.mockImplementation(menggantung)
    tampak('visible')
    tampak('hidden')
    await maju(60_000)
    expect(vi.getTimerCount()).toBe(0)
    expect(SumberPalsu.semua).toHaveLength(1)

    ambil.mockImplementation(keadaan(3))
    tampak('visible')
    await maju(0)
    expect(SumberPalsu.hidup).toHaveLength(1)
    henti()
  })

  test('halaman yang dibuka dalam keadaan tersembunyi belum menyambung', async () => {
    dokumen.visibilityState = 'hidden'
    const henti = mulai()
    expect(SumberPalsu.semua).toHaveLength(0)
    tampak('visible')
    await maju(0)
    expect(SumberPalsu.hidup).toHaveLength(1)
    henti()
  })

  test('setelah dihentikan tidak ada lagi panggilan balik', async () => {
    let jawab!: (r: Response) => void
    ambil.mockImplementation(() => new Promise<Response>((r) => (jawab = r)))
    const henti = mulai()
    const sumber = terakhir()
    sumber.putus()
    henti()
    kabar = []
    jawab(new Response(JSON.stringify({ versi: 9 })))
    sumber.kirim(10)
    sumber.putus()
    tampak('hidden')
    tampak('visible')
    await maju(60_000)
    expect(versi).toEqual([])
    expect(kabar).toEqual([])
    expect(SumberPalsu.semua).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  test('dihentikan dari dalam kabar', async () => {
    const terima = vi.fn()
    let henti = () => {}
    henti = sambung('abcd1234', terima, (s) => {
      if (s === 'tersambung') henti()
    })
    terakhir().kirim(1)
    await maju(60_000)
    expect(terima).not.toHaveBeenCalled()
    expect(SumberPalsu.hidup).toHaveLength(0)
  })
})

describe('bangunkan', () => {
  const sehat = async () => new Response('ok')

  test('mencoba lagi sampai berhasil', async () => {
    ambil.mockImplementationOnce(galat(502)).mockImplementationOnce(putusJaringan).mockImplementationOnce(menggantung).mockImplementation(sehat)
    const hasil = bangunkan()
    await maju(60_000)
    await expect(hasil).resolves.toBe(true)
    expect(ambil).toHaveBeenCalledTimes(4)
    expect(ambil.mock.calls[0][0]).toBe('https://server.contoh/sehat')
  })

  test.each([
    ['menjawab 502', galat(502)],
    ['menggantung', menggantung],
  ])('false tepat pada batas saat server terus %s', async (_, jawaban) => {
    ambil.mockImplementation(jawaban)
    let hasil: boolean | undefined
    void bangunkan(25_000).then((h) => (hasil = h))
    await maju(24_999)
    expect(hasil).toBeUndefined()
    await maju(1)
    expect(hasil).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  test('batas bawaannya 2 menit, dengan jeda antar percobaan', async () => {
    ambil.mockImplementation(galat(502))
    let hasil: boolean | undefined
    void bangunkan().then((h) => (hasil = h))
    await maju(119_999)
    expect(hasil).toBeUndefined()
    await maju(1)
    expect(hasil).toBe(false)
    expect(ambil.mock.calls.length).toBeLessThanOrEqual(60)
  })
})
