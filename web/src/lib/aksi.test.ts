import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { buatGerbang } from './aksi.ts'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const maju = (ms: number) => vi.advanceTimersByTimeAsync(ms)

test('ketukan kedua selama permintaan berjalan diabaikan', async () => {
  const gerbang = buatGerbang(() => {}, 600)
  let jawab = () => {}
  const aksi = vi.fn(() => new Promise<void>((r) => (jawab = r)))
  void gerbang('kursi-1', aksi)
  void gerbang('kursi-1', aksi)
  await maju(5_000)
  void gerbang('kursi-1', aksi)
  expect(aksi).toHaveBeenCalledTimes(1)
  jawab()
  await maju(0)
  void gerbang('kursi-1', aksi)
  expect(aksi).toHaveBeenCalledTimes(2)
})

// "Panggil" berubah menjadi "Selesai" di tempat yang sama begitu server menjawab.
test('jawaban cepat: ketukan kedua tidak mengenai tombol berikutnya', async () => {
  const gerbang = buatGerbang(() => {}, 600)
  const panggil = vi.fn(async () => {})
  const selesai = vi.fn(async () => {})
  void gerbang('kursi-1', panggil)
  await maju(300)
  void gerbang('kursi-1', selesai)
  expect(selesai).not.toHaveBeenCalled()
  await maju(300)
  void gerbang('kursi-1', selesai)
  expect(selesai).toHaveBeenCalledTimes(1)
})

test('kursi lain tidak ikut tertahan, dan yang sibuk dikabarkan', async () => {
  const kabar = vi.fn()
  const gerbang = buatGerbang(kabar, 600)
  const aksi = vi.fn(async () => {})
  void gerbang('kursi-1', aksi)
  void gerbang('kursi-2', aksi)
  expect(aksi).toHaveBeenCalledTimes(2)
  expect(kabar).toHaveBeenLastCalledWith(new Set(['kursi-1', 'kursi-2']))
  await maju(600)
  expect(kabar).toHaveBeenLastCalledWith(new Set())
})

test('aksi yang gagal tidak mengunci tombol selamanya', async () => {
  const gerbang = buatGerbang(() => {}, 600)
  const hasil = gerbang('a', async () => {
    throw new Error('gagal')
  }).catch((e) => e.message)
  await maju(600)
  expect(await hasil).toBe('gagal')
  const aksi = vi.fn(async () => {})
  void gerbang('a', aksi)
  expect(aksi).toHaveBeenCalled()
})
