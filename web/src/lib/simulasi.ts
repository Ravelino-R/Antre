import type { Keadaan } from './api.ts'
import { statusNomor, type Panggilan } from './tampil.ts'

/** Antrean yang dimainkan di beranda, dengan aturan server tetapi tanpa server. */
export interface Simulasi {
  keadaan: Keadaan
  saya: number | null // nomor pengunjung
  baru: Panggilan | null // panggilan terakhir
}

type Isi = Pick<Keadaan, 'versi' | 'kursi'> & { menunggu: number[] }

const NOMOR_SAYA = 15
const LAYANAN = 25 // menit, sama dengan rataAwal di server/internal/antrean/perkiraan.go

/**
 * Sama dengan Perkiraan di server: tiap orang masuk ke kursi yang paling cepat kosong.
 * Jam simulasi diam, jadi kursi yang terisi selalu tersisa satu layanan penuh.
 */
function susun({ versi, kursi, menunggu }: Isi): Keadaan {
  const waktu = (menit: number) => new Date(menit * 60_000).toISOString()
  const sisa: number[] = kursi.map((c) => (c.nomor === null ? 0 : LAYANAN))
  return {
    kode: 'simulasi',
    versi,
    sekarang: waktu(0),
    berakhir: waktu(24 * 60),
    kursi,
    menunggu: menunggu.map((nomor) => {
      const menit = Math.min(...sisa)
      sisa[sisa.indexOf(menit)] += LAYANAN
      return { nomor, giliran: waktu(menit) }
    }),
    dilewati: [],
  }
}

function ubah(s: Simulasi, isi: Partial<Isi>): Keadaan {
  const { versi, kursi, menunggu } = s.keadaan
  return susun({ versi: versi + 1, kursi, menunggu: menunggu.map((t) => t.nomor), ...isi })
}

const isiKursi = (s: Simulasi, kursi: number, nomor: number | null) =>
  s.keadaan.kursi.map((c) => (c.kursi === kursi ? { ...c, nomor } : c))

export const mulai = (): Simulasi => ({
  keadaan: susun({
    versi: 1,
    kursi: [
      { kursi: 1, buka: true, nomor: 11 },
      { kursi: 2, buka: true, nomor: null },
    ],
    menunggu: [12, 13, 14],
  }),
  saya: null,
  baru: null,
})

// Aksi yang ditolak mengembalikan keadaan yang sama persis.

export function ambil(s: Simulasi): Simulasi {
  if (s.saya !== null) return s
  const menunggu = [...s.keadaan.menunggu.map((t) => t.nomor), NOMOR_SAYA]
  return { ...s, keadaan: ubah(s, { menunggu }), saya: NOMOR_SAYA }
}

export function panggil(s: Simulasi, kursi: number): Simulasi {
  const [nomor, ...menunggu] = s.keadaan.menunggu.map((t) => t.nomor) // selalu urut dari yang terkecil
  const kosong = s.keadaan.kursi.some((c) => c.kursi === kursi && c.nomor === null)
  if (!kosong || nomor === undefined) return s
  return { ...s, keadaan: ubah(s, { kursi: isiKursi(s, kursi, nomor), menunggu }), baru: { kursi, nomor } }
}

export function selesai(s: Simulasi, kursi: number): Simulasi {
  const terisi = s.keadaan.kursi.some((c) => c.kursi === kursi && c.nomor !== null)
  return terisi ? { ...s, keadaan: ubah(s, { kursi: isiKursi(s, kursi, null) }) } : s
}

/** Langkah berikutnya untuk pengunjung, dari keadaan mana pun. */
export function panduan({ keadaan, saya }: Simulasi): string {
  if (saya === null) {
    if (keadaan.menunggu.length === 0) return 'Antrean kosong. Tarik karcis di HP.'
    return keadaan.versi === 1
      ? 'Coba di sini. Tarik karcis di HP.'
      : 'TV ikut berubah. Sekarang tarik karcis di HP.'
  }
  const status = statusNomor(keadaan, saya)
  if (status.jenis === 'dipanggil') return `HP dan TV berubah bersamaan. Tekan Selesai di kursi ${status.kursi}.`
  if (status.jenis !== 'menunggu') return 'Selesai. Tekan Ulangi untuk mencoba lagi.'
  if (keadaan.kursi.every((c) => c.nomor !== null)) return 'Kedua kursi terisi. Tekan Selesai.'
  return status.didepan === 0 ? 'Anda berikutnya. Tekan Panggil.' : 'Sekarang Anda tukang cukurnya. Tekan Panggil.'
}
