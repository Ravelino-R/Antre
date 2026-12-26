import type { Keadaan } from './api.ts'

export type StatusNomor =
  | { jenis: 'menunggu'; didepan: number; menit: number }
  | { jenis: 'dipanggil'; kursi: number }
  | { jenis: 'dilewati' | 'selesai' }

export const label = (nomor: number): string => `A-${String(nomor).padStart(3, '0')}`

// Di bawah 3 menit "sebentar lagi"; selebihnya dibulatkan ke kelipatan 5 menit terdekat.
export const teksTunggu = (menit: number): string =>
  menit < 3 ? 'sebentar lagi' : `kira-kira ${Math.round(menit / 5) * 5} menit`

/**
 * Nomor yang tidak ada di daftar mana pun dianggap selesai: server tidak lagi
 * mengirim nomor yang selesai atau batal. Jadi `k` harus sudah memuat nomor itu,
 * yaitu versinya tidak lebih lama dari jawaban saat nomor diambil.
 */
export function statusNomor(k: Keadaan, nomor: number): StatusNomor {
  const kursi = k.kursi.find((c) => c.nomor === nomor)
  if (kursi) return { jenis: 'dipanggil', kursi: kursi.kursi }
  const didepan = k.menunggu.findIndex((t) => t.nomor === nomor)
  if (didepan >= 0) {
    // Selisih dua waktu server, jadi jam HP yang salah tidak berpengaruh.
    const selisih = Date.parse(k.menunggu[didepan].giliran) - Date.parse(k.sekarang)
    return { jenis: 'menunggu', didepan, menit: Math.max(0, selisih / 60_000) }
  }
  return { jenis: k.dilewati.includes(nomor) ? 'dilewati' : 'selesai' }
}
