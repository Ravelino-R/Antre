import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import * as api from './api.ts'

const ambil = vi.fn<(url: string, pilihan?: RequestInit) => Promise<Response>>()
const json = (isi: unknown, status = 200) => new Response(JSON.stringify(isi), { status })

beforeEach(() => {
  vi.stubGlobal('fetch', ambil)
  vi.stubEnv('VITE_API', 'https://server.contoh/')
  ambil.mockReset().mockImplementation(async () => json({ ok: true }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const K = 'abcd1234'
const KUNCI = 'kunci-rahasia-sekali'

test.each<[string, () => Promise<unknown>, string, string, boolean, unknown]>([
  ['buatDemo', () => api.buatDemo(), 'POST', '/api/toko', false, undefined],
  ['ambilKeadaan', () => api.ambilKeadaan(K), 'GET', `/api/toko/${K}`, false, undefined],
  ['ambilNomor', () => api.ambilNomor(K, KUNCI, 'Budi'), 'POST', `/api/toko/${K}/nomor`, true, { nama: 'Budi' }],
  ['batalkan', () => api.batalkan(K, KUNCI, 15), 'POST', `/api/toko/${K}/nomor/15/batal`, true, undefined],
  ['panggil', () => api.panggil(K, KUNCI, 2), 'POST', `/api/toko/${K}/kursi/2/panggil`, true, undefined],
  ['panggil ulang', () => api.panggil(K, KUNCI, 2, 9), 'POST', `/api/toko/${K}/kursi/2/panggil`, true, { nomor: 9 }],
  ['selesai', () => api.selesai(K, KUNCI, 11), 'POST', `/api/toko/${K}/nomor/11/selesai`, true, undefined],
  ['lewati', () => api.lewati(K, KUNCI, 11), 'POST', `/api/toko/${K}/nomor/11/lewati`, true, undefined],
  ['aturKursi', () => api.aturKursi(K, KUNCI, 3, false), 'PUT', `/api/toko/${K}/kursi/3`, true, { buka: false }],
  ['daftarNama', () => api.daftarNama(K, KUNCI), 'GET', `/api/toko/${K}/nama`, true, undefined],
])('%s', async (_, panggilan, metode, jalur, berkunci, isi) => {
  await expect(panggilan()).resolves.toEqual({ ok: true })
  expect(ambil).toHaveBeenCalledTimes(1)
  const [url, p] = ambil.mock.calls[0]
  expect(url).toBe(`https://server.contoh${jalur}`)
  expect(url).not.toContain(KUNCI)
  expect(p?.method).toBe(metode)
  expect(new Headers(p?.headers).get('Authorization')).toBe(berkunci ? `Bearer ${KUNCI}` : null)
  expect(p?.body === undefined ? undefined : JSON.parse(p.body as string)).toEqual(isi)
})

test('galat server membawa kode, status, dan pesan', async () => {
  ambil.mockResolvedValue(json({ kode: 'penuh', pesan: 'Antrean sudah penuh.' }, 409))
  const g = await api.ambilNomor(K, KUNCI, '').catch((e) => e)
  expect(g).toBeInstanceOf(api.GalatApi)
  expect(g).toMatchObject({ kode: 'penuh', status: 409, message: 'Antrean sudah penuh.' })
})

test.each(['<html>Bad Gateway</html>', '', 'null'])('galat dengan isi %j tidak merusak apa pun', async (isi) => {
  ambil.mockResolvedValue(new Response(isi, { status: 502 }))
  await expect(api.ambilKeadaan(K)).rejects.toMatchObject({ kode: 'server', status: 502 })
})

test('jaringan gagal', async () => {
  ambil.mockRejectedValue(new TypeError('Failed to fetch'))
  await expect(api.ambilKeadaan(K)).rejects.toMatchObject({ kode: 'jaringan', status: 0 })
})

test('jawaban berhasil yang bukan JSON dianggap gangguan jaringan', async () => {
  ambil.mockResolvedValue(new Response('<html>'))
  await expect(api.ambilKeadaan(K)).rejects.toMatchObject({ kode: 'jaringan', status: 0 })
})

describe('batas waktu 15 detik', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())
  const gagalSaatBatal = (p?: RequestInit) =>
    new Promise<never>((_, tolak) => p?.signal?.addEventListener('abort', () => tolak(new Error('batal'))))

  test.each([
    ['server tidak menjawab', (p?: RequestInit) => gagalSaatBatal(p)],
    ['isi jawaban tidak selesai', async (p?: RequestInit) => ({ ok: true, json: () => gagalSaatBatal(p) }) as unknown as Response],
  ])('%s', async (_, jawaban) => {
    ambil.mockImplementation((_, p) => jawaban(p))
    let galat: unknown
    void api.panggil(K, KUNCI, 1).catch((e) => (galat = e))
    await vi.advanceTimersByTimeAsync(14_999)
    expect(galat).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(galat).toMatchObject({ kode: 'jaringan', status: 0 })
    expect(vi.getTimerCount()).toBe(0)
  })

  test('sinyal dari pemanggil tetap membatalkan', async () => {
    ambil.mockImplementation((_, p) => gagalSaatBatal(p))
    const pembatal = new AbortController()
    const hasil = api.ambilKeadaan(K, pembatal.signal).catch((e) => e)
    pembatal.abort()
    expect(await hasil).toMatchObject({ kode: 'jaringan' })
    expect(vi.getTimerCount()).toBe(0)
  })
})
