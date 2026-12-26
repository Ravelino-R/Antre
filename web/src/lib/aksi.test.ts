import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { buatGerbang, yangBergeser } from './aksi.ts'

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

describe('tombol yang bergeser', () => {
  // "Tutup kursi" 1 menghapus kartunya, lalu "Lewati" kursi 2 menempati letak yang sama.
  test.each([
    ['jawaban cepat', 130],
    ['jawaban lambat, saat kunci ketukan pertama sudah habis', 900],
  ])('%s: ketukan kedua tidak mengenai kursi lain', async (_, lama) => {
    const gerbang = buatGerbang(() => {}, 600)
    const lewati = vi.fn(async () => {})
    void gerbang('kursi-1', () => new Promise((r) => setTimeout(r, lama)), 'kursi-1:tutup')
    await maju(lama)
    gerbang.tahan(['kursi-2:lewati-12'])
    void gerbang('kursi-2', lewati, 'kursi-2:lewati-12')
    await maju(599)
    void gerbang('kursi-2', lewati, 'kursi-2:lewati-12')
    expect(lewati).not.toHaveBeenCalled()
    await maju(1)
    void gerbang('kursi-2', lewati, 'kursi-2:lewati-12')
    expect(lewati).toHaveBeenCalledTimes(1)
  })

  test('geseran berikutnya memperpanjang, dan tombol yang diam tidak tertahan', async () => {
    const gerbang = buatGerbang(() => {}, 600)
    const aksi = vi.fn(async () => {})
    gerbang.tahan(['a'])
    await maju(400)
    gerbang.tahan(['a'])
    await maju(400)
    void gerbang('a', aksi, 'a')
    expect(aksi).not.toHaveBeenCalled()
    void gerbang('b', aksi, 'b')
    expect(aksi).toHaveBeenCalledTimes(1)
  })

  test('yangBergeser: tombol baru dan yang letaknya berubah', () => {
    const lama = new Map([
      ['diam', { x: 10, y: 20 }],
      ['turun', { x: 10, y: 80 }],
      ['hilang', { x: 10, y: 140 }],
    ])
    const kini = new Map([
      ['diam', { x: 10, y: 20 }],
      ['turun', { x: 10, y: 200 }],
      ['baru', { x: 10, y: 80 }],
    ])
    expect(yangBergeser(lama, kini)).toEqual(['turun', 'baru'])
  })
})
