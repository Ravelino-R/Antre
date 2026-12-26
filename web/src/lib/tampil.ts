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

/** Sisa menit sejak keadaan tiba, dari performance.now() supaya jam HP tidak berpengaruh. */
export const sisaMenit = (menit: number, tiba: number, kini: number): number =>
  Math.max(0, menit - Math.max(0, kini - tiba) / 60_000)

export interface Panggilan {
  kursi: number
  nomor: number
}

/** Kursi yang nomornya berganti. Keadaan pertama hanya gambaran awal, bukan panggilan. */
export function panggilanBaru(lama: Keadaan | null, baru: Keadaan): Panggilan[] {
  if (!lama) return []
  return baru.kursi.flatMap(({ kursi, nomor }) =>
    nomor !== null && lama.kursi.find((c) => c.kursi === kursi)?.nomor !== nomor ? [{ kursi, nomor }] : [],
  )
}

/** Nomor yang namanya belum pernah ditanyakan ke server. */
export function tanpaNama(k: Keadaan, sudah: ReadonlySet<number>): number[] {
  const semua = [...k.kursi.flatMap((c) => c.nomor ?? []), ...k.menunggu.map((t) => t.nomor), ...k.dilewati]
  return semua.filter((n) => !sudah.has(n))
}
