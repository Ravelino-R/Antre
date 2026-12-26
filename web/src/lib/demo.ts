import { buatDemo, type Keadaan } from './api.ts'
import { simpanKunciTukang } from './simpanan.ts'
import type { Panggilan } from './tampil.ts'

/** Menunggu server bangun, lalu membuat demo. null kalau server tidak bangun. */
export async function bukaDemo(bangun: Promise<boolean>): Promise<string | null> {
  if (!(await bangun)) return null
  const { kunci, keadaan } = await buatDemo()
  simpanKunciTukang(keadaan.kode, kunci)
  return keadaan.kode
}

const NOMOR_CONTOH = 90

/** Langkah ke-`i` dari antrean contoh di beranda. Tidak pernah menyentuh server. */
export function contohKe(i: number): { keadaan: Keadaan; baru: Panggilan } {
  const nomor = (n: number) => 1 + ((10 + i + n) % NOMOR_CONTOH)
  const kursiBaru = 1 + ((i + 1) % 2)
  const waktu = new Date(0).toISOString()
  return {
    baru: { kursi: kursiBaru, nomor: nomor(1) },
    keadaan: {
      kode: 'contoh',
      versi: i,
      sekarang: waktu,
      berakhir: waktu,
      kursi: [1, 2].map((kursi) => ({ kursi, buka: true, nomor: nomor(kursi === kursiBaru ? 1 : 0) })),
      menunggu: [2, 3, 4].map((n) => ({ nomor: nomor(n), giliran: waktu })),
      dilewati: [],
    },
  }
}
