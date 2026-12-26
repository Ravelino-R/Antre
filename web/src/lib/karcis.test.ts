import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Keadaan } from './api.ts'

const KODE = 'abcd1234'
const ambil = vi.fn<(url: string, pilihan?: RequestInit) => Promise<Response>>()
let isi: Map<string, string>

const keadaan = (versi: number, menunggu: number[] = [], lain: Partial<Keadaan> = {}): Keadaan => ({
  kode: KODE,
  versi,
  sekarang: '2026-12-26T01:00:00Z',
  berakhir: '2026-12-27T01:00:00Z',
  kursi: [{ kursi: 1, buka: true, nomor: null }],
  menunggu: menunggu.map((nomor) => ({ nomor, giliran: '2026-12-26T01:10:00Z' })),
  dilewati: [],
  ...lain,
})
const jawab = (badan: unknown, status = 200) => new Response(JSON.stringify(badan), { status })
const kunciTerkirim = (ke: number) => (ambil.mock.calls[ke][1]!.headers as Record<string, string>).Authorization

beforeEach(() => {
  vi.resetModules()
  isi = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => isi.get(k) ?? null,
    setItem: (k: string, v: string) => void isi.set(k, v),
  })
  vi.stubGlobal('fetch', ambil)
  ambil.mockReset()
})
afterEach(() => void vi.unstubAllGlobals())
const muat = () => import('./karcis.ts')

describe('ambil', () => {
  test('kunci dan permintaan tersimpan sebelum server dihubungi', async () => {
    const { ambil: mintaNomor, bacaKarcis } = await muat()
    ambil.mockImplementation(async () => {
      expect(isi.get(`antre:hp:${KODE}`)).toMatch(/^[ -~]{16,128}$/)
      expect(bacaKarcis(KODE)).toEqual({ tahap: 'minta', nama: 'Budi' })
      return jawab({ nomor: 15, keadaan: keadaan(7, [15]) })
    })
    const hasil = await mintaNomor(KODE, 'Budi')
    expect(hasil.karcis).toEqual({ tahap: 'punya', nomor: 15, versi: 7 })
    expect(bacaKarcis(KODE)).toEqual(hasil.karcis)
    expect(ambil).toHaveBeenCalledTimes(1)
  })

  test('jawaban hilang: setelah dimuat ulang, permintaan memakai kunci yang sama', async () => {
    ambil.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const awal = await muat()
    await expect(awal.ambil(KODE, 'Budi')).rejects.toMatchObject({ kode: 'jaringan' })
    vi.resetModules()
    const lagi = await muat()
    expect(lagi.bacaKarcis(KODE)).toEqual({ tahap: 'minta', nama: 'Budi' })
    ambil.mockResolvedValueOnce(jawab({ nomor: 15, keadaan: keadaan(7, [15]) }))
    await lagi.ambil(KODE, 'Budi')
    expect(kunciTerkirim(1)).toBe(kunciTerkirim(0))
  })

  test('ditolak dengan jelas: kembali ke formulir', async () => {
    ambil.mockResolvedValue(jawab({ kode: 'penuh', pesan: 'Antrean sudah penuh.' }, 409))
    const { ambil: mintaNomor, bacaKarcis } = await muat()
    await expect(mintaNomor(KODE, '')).rejects.toMatchObject({ message: 'Antrean sudah penuh.' })
    expect(bacaKarcis(KODE)).toEqual({ tahap: 'kosong' })
  })
})

describe('batal', () => {
  test('nomor dilupakan, dan mengambil lagi memakai kunci baru', async () => {
    const { ambil: mintaNomor, batal, mulaiLagi, bacaKarcis } = await muat()
    ambil.mockResolvedValueOnce(jawab({ nomor: 15, keadaan: keadaan(7, [15]) }))
    await mintaNomor(KODE, '')
    ambil.mockResolvedValueOnce(jawab(keadaan(8)))
    await batal(KODE, { tahap: 'punya', nomor: 15, versi: 7 })
    expect(bacaKarcis(KODE)).toEqual({ tahap: 'batal', nomor: 15 })
    expect(mulaiLagi(KODE)).toEqual({ tahap: 'kosong' })
    ambil.mockResolvedValueOnce(jawab({ nomor: 16, keadaan: keadaan(9, [16]) }))
    await mintaNomor(KODE, '')
    expect(kunciTerkirim(2)).not.toBe(kunciTerkirim(0))
  })

  test('ditolak karena baru saja dipanggil: nomor tetap dimiliki', async () => {
    const { batal, bacaKarcis } = await muat()
    ambil.mockResolvedValue(jawab({ kode: 'status', pesan: 'Status nomor itu sudah berubah.' }, 409))
    await expect(batal(KODE, { tahap: 'punya', nomor: 15, versi: 7 })).rejects.toMatchObject({ kode: 'status' })
    expect(bacaKarcis(KODE)).toEqual({ tahap: 'punya', nomor: 15, versi: 7 })
  })
})

describe('tampilanKarcis', () => {
  const punya = { tahap: 'punya', nomor: 15, versi: 7 } as const

  test('keadaan yang lebih lama dari nomornya tidak pernah dipakai', async () => {
    const { tampilanKarcis } = await muat()
    expect(tampilanKarcis(punya, null)).toEqual({ jenis: 'memuat', nomor: 15 })
    expect(tampilanKarcis(punya, keadaan(6))).toEqual({ jenis: 'memuat', nomor: 15 })
    expect(tampilanKarcis(punya, keadaan(7, [12, 15]))).toMatchObject({ jenis: 'menunggu', nomor: 15, didepan: 1 })
    expect(tampilanKarcis(punya, keadaan(8))).toEqual({ jenis: 'selesai', nomor: 15 })
  })

  test('siaran yang mendahului jawaban pembatalan tidak tampil sebagai selesai', async () => {
    const { tampilanKarcis } = await muat()
    const membatalkan = { ...punya, membatalkan: true }
    expect(tampilanKarcis(membatalkan, keadaan(7, [15]))).toMatchObject({ jenis: 'menunggu' })
    expect(tampilanKarcis(membatalkan, keadaan(8))).toEqual({ jenis: 'batal', nomor: 15 })
  })

  test('kosong, meminta, dan batal tidak bergantung pada keadaan', async () => {
    const { tampilanKarcis } = await muat()
    expect(tampilanKarcis({ tahap: 'kosong' }, keadaan(8))).toEqual({ jenis: 'formulir', nama: '' })
    expect(tampilanKarcis({ tahap: 'minta', nama: 'Budi' }, keadaan(8))).toEqual({ jenis: 'formulir', nama: 'Budi' })
    expect(tampilanKarcis({ tahap: 'batal', nomor: 15 }, keadaan(8))).toEqual({ jenis: 'batal', nomor: 15 })
  })
})

test.each(['bukan json', 'null', '{"tahap":"punya"}', '{"tahap":"minta"}', '{"tahap":"lain"}'])(
  'catatan rusak %j dianggap kosong',
  async (nilai) => {
    isi.set(`antre:karcis:${KODE}`, nilai)
    const { bacaKarcis } = await muat()
    expect(bacaKarcis(KODE)).toEqual({ tahap: 'kosong' })
  },
)
