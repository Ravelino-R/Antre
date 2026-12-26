import { expect, test } from 'vitest'
import { bacaRute } from './rute.ts'

test.each([
  ['', { layar: 'beranda' }],
  ['#', { layar: 'beranda' }],
  ['#/', { layar: 'beranda' }],
  ['#/a/abcd1234', { layar: 'pelanggan', kode: 'abcd1234' }],
  ['#/t/abcd1234', { layar: 'tukang', kode: 'abcd1234' }],
  ['#/tv/abcd1234', { layar: 'tv', kode: 'abcd1234' }],
  ['#/tv/abcd1234/', { layar: 'tv', kode: 'abcd1234' }],
  // Kode yang pasti ditolak server tidak perlu ditanyakan.
  ['#/a/salah', { layar: 'kode_salah' }],
  ['#/t/ABCD-234', { layar: 'kode_salah' }],
  ['#/a/%E0%A4%A', { layar: 'kode_salah' }],
  ['#/a', { layar: 'tidak_ada' }],
  ['#/x/abcd1234', { layar: 'tidak_ada' }],
  ['#/a/abcd1234/lagi', { layar: 'tidak_ada' }],
  ['#tentang', { layar: 'tidak_ada' }],
])('%s', (hash, rute) => {
  expect(bacaRute(hash)).toEqual(rute)
})
