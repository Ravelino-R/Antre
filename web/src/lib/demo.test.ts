import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const ambil = vi.fn<() => Promise<Response>>()
const isi = new Map<string, string>()

beforeEach(() => {
  vi.resetModules()
  isi.clear()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => isi.get(k) ?? null,
    setItem: (k: string, v: string) => void isi.set(k, v),
  })
  vi.stubGlobal('fetch', ambil)
  ambil.mockReset().mockImplementation(
    async () => new Response(JSON.stringify({ kunci: 'k'.repeat(43), keadaan: { kode: 'abcd1234' } }), { status: 201 }),
  )
})
afterEach(() => void vi.unstubAllGlobals())

test('ditekan sebelum server bangun: menunggu, lalu membuat demo dan menyimpan kuncinya', async () => {
  const { bukaDemo } = await import('./demo.ts')
  const { bacaKunciTukang } = await import('./simpanan.ts')
  let bangun!: (b: boolean) => void
  const hasil = bukaDemo(new Promise<boolean>((r) => (bangun = r)))
  await Promise.resolve()
  expect(ambil).not.toHaveBeenCalled()
  bangun(true)
  expect(await hasil).toBe('abcd1234')
  expect(bacaKunciTukang('abcd1234')).toEqual({ jenis: 'ada', kunci: 'k'.repeat(43) })
})

test('server tidak bangun: tidak ada demo yang diminta', async () => {
  const { bukaDemo } = await import('./demo.ts')
  expect(await bukaDemo(Promise.resolve(false))).toBeNull()
  expect(ambil).not.toHaveBeenCalled()
})

test('antrean contoh berputar tanpa nomor ganda', async () => {
  const { contohKe } = await import('./demo.ts')
  for (let i = 0; i < 30; i++) {
    const { keadaan: k, baru } = contohKe(i)
    const semua = [...k.kursi.flatMap((c) => c.nomor ?? []), ...k.menunggu.map((t) => t.nomor)]
    expect(new Set(semua).size).toBe(semua.length)
    expect(k.kursi.find((c) => c.kursi === baru.kursi)?.nomor).toBe(baru.nomor)
  }
})
