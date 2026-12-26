import { afterEach, beforeEach, expect, test, vi } from 'vitest'

beforeEach(() => vi.resetModules())
afterEach(() => vi.unstubAllGlobals())

const muat = () => import('./simpanan.ts')

function penyimpanan() {
  const isi = new Map<string, string>()
  return {
    isi,
    getItem: (k: string) => isi.get(k) ?? null,
    setItem: (k: string, v: string) => void isi.set(k, v),
  }
}

test('memakai localStorage', async () => {
  const p = penyimpanan()
  vi.stubGlobal('localStorage', p)
  const { simpanan } = await muat()
  expect(simpanan.ambil('a')).toBeNull()
  simpanan.simpan('a', 'satu')
  expect(p.isi.get('a')).toBe('satu')
  p.isi.set('a', 'dari tab lain')
  expect(simpanan.ambil('a')).toBe('dari tab lain')
})

test('memakai memori kalau localStorage melempar galat', async () => {
  const tolak = () => {
    throw new Error('ditolak')
  }
  vi.stubGlobal('localStorage', { getItem: tolak, setItem: tolak })
  const { simpanan } = await muat()
  expect(simpanan.ambil('a')).toBeNull()
  simpanan.simpan('a', 'satu')
  expect(simpanan.ambil('a')).toBe('satu')
})

test('nilai baru menang atas yang lama kalau penulisan ditolak', async () => {
  const p = penyimpanan()
  p.isi.set('a', 'lama')
  p.setItem = () => {
    throw new Error('penuh')
  }
  vi.stubGlobal('localStorage', p)
  const { simpanan } = await muat()
  simpanan.simpan('a', 'baru')
  expect(simpanan.ambil('a')).toBe('baru')
})

test('kunciHP: acak, tetap per toko, dan diterima server', async () => {
  vi.stubGlobal('localStorage', penyimpanan())
  const { kunciHP } = await muat()
  const a = kunciHP('toko0001')
  expect(a).toMatch(/^[ -~]{16,128}$/)
  expect(kunciHP('toko0001')).toBe(a)
  expect(kunciHP('toko0002')).not.toBe(a)
})

test('kunciHP mengganti nilai tersimpan yang pasti ditolak server', async () => {
  const p = penyimpanan()
  p.isi.set('antre:hp:toko0001', 'pendek')
  vi.stubGlobal('localStorage', p)
  const { kunciHP } = await muat()
  const kunci = kunciHP('toko0001')
  expect(kunci.length).toBeGreaterThanOrEqual(16)
  expect(p.isi.get('antre:hp:toko0001')).toBe(kunci)
})

test('kunci tukang cukur: ada, tidak ada, atau rusak', async () => {
  const p = penyimpanan()
  vi.stubGlobal('localStorage', p)
  const { bacaKunciTukang, simpanKunciTukang } = await muat()
  expect(bacaKunciTukang('toko0001')).toEqual({ jenis: 'tidak_ada' })
  simpanKunciTukang('toko0001', 'x'.repeat(43))
  expect(bacaKunciTukang('toko0001')).toEqual({ jenis: 'ada', kunci: 'x'.repeat(43) })
  // Karakter ini membuat fetch gagal sebelum terkirim, seolah-olah jaringannya putus.
  p.isi.set('antre:tukang:toko0001', 'kunci-yang-rusak-\u2026-sekali')
  expect(bacaKunciTukang('toko0001')).toEqual({ jenis: 'rusak' })
})
