import { describe, expect, test } from 'vitest'
import type { Keadaan } from './api.ts'
import { label, panggilanBaru, sisaMenit, statusNomor, tanpaNama, teksTunggu } from './tampil.ts'

test('label memakai tiga angka', () => {
  expect(label(14)).toBe('A-014')
  expect(label(1)).toBe('A-001')
  expect(label(114)).toBe('A-114')
})

test.each([
  [0, 'sebentar lagi'],
  [2, 'sebentar lagi'],
  [3, 'kira-kira 5 menit'],
  [7, 'kira-kira 5 menit'],
  [8, 'kira-kira 10 menit'],
  [23, 'kira-kira 25 menit'],
  [60, 'kira-kira 60 menit'],
])('teksTunggu(%d) = %s', (menit, teks) => {
  expect(teksTunggu(menit)).toBe(teks)
})

describe('statusNomor', () => {
  // Jam server sengaja jauh dari jam mesin tes.
  const k: Keadaan = {
    kode: 'abcd1234',
    versi: 3,
    sekarang: '2001-02-03T04:00:00.123456Z',
    berakhir: '2001-02-04T04:00:00Z',
    kursi: [
      { kursi: 1, buka: true, nomor: 11 },
      { kursi: 2, buka: true, nomor: null },
    ],
    menunggu: [
      { nomor: 12, giliran: '2001-02-03T04:00:00.123456Z' },
      { nomor: 13, giliran: '2001-02-03T04:25:00.123456Z' },
      { nomor: 15, giliran: '2001-02-03T03:59:00Z' },
    ],
    dilewati: [9],
  }

  test('menunggu: menit dihitung dari jam server, bukan jam HP', () => {
    expect(statusNomor(k, 13)).toEqual({ jenis: 'menunggu', didepan: 1, menit: 25 })
  })
  test('menit tidak pernah negatif', () => {
    expect(statusNomor(k, 15)).toEqual({ jenis: 'menunggu', didepan: 2, menit: 0 })
  })
  test('dipanggil', () => {
    expect(statusNomor(k, 11)).toEqual({ jenis: 'dipanggil', kursi: 1 })
  })
  test('dilewati', () => {
    expect(statusNomor(k, 9)).toEqual({ jenis: 'dilewati' })
  })
  test('nomor yang tidak ada di daftar mana pun dianggap selesai', () => {
    expect(statusNomor(k, 10)).toEqual({ jenis: 'selesai' })
  })
})

test('sisaMenit menghitung mundur dari saat keadaan diterima', () => {
  const tiba = 5_000 // performance.now(), bukan jam dinding
  expect(sisaMenit(25, tiba, tiba)).toBe(25)
  // Halaman yang baru bangun: keadaan tiba sesudah detak jam terakhir.
  expect(sisaMenit(25, tiba, tiba - 10 * 60_000)).toBe(25)
  expect(sisaMenit(25, tiba, tiba + 10 * 60_000)).toBe(15)
  expect(sisaMenit(25, tiba, tiba + 60 * 60_000)).toBe(0)
})

describe('panggilanBaru', () => {
  const k = (...nomor: (number | null)[]) =>
    ({ kursi: nomor.map((n, i) => ({ kursi: i + 1, buka: true, nomor: n })) }) as Keadaan

  test('keadaan pertama bukan panggilan', () => {
    expect(panggilanBaru(null, k(11, 12))).toEqual([])
  })
  test('hanya kursi yang nomornya berganti', () => {
    expect(panggilanBaru(k(11, null), k(11, 12))).toEqual([{ kursi: 2, nomor: 12 }])
    expect(panggilanBaru(k(11, 12), k(13, 14))).toEqual([
      { kursi: 1, nomor: 13 },
      { kursi: 2, nomor: 14 },
    ])
    expect(panggilanBaru(k(11, 12), k(null, 12))).toEqual([])
  })
})

test('tanpaNama: nomor yang belum pernah ditanyakan', () => {
  const k = {
    kursi: [{ kursi: 1, buka: true, nomor: 11 }, { kursi: 2, buka: true, nomor: null }],
    menunggu: [{ nomor: 12, giliran: '' }, { nomor: 13, giliran: '' }],
    dilewati: [9],
  } as unknown as Keadaan
  expect(tanpaNama(k, new Set())).toEqual([11, 12, 13, 9])
  expect(tanpaNama(k, new Set([9, 11, 12]))).toEqual([13])
})
