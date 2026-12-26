import { ambilNomor, batalkan, GalatApi, type Keadaan } from './api.ts'
import { gantiKunciHP, kunciHP, simpanan } from './simpanan.ts'
import { statusNomor, type StatusNomor } from './tampil.ts'

/** Yang diingat HP ini tentang nomornya di satu barbershop. */
export type Karcis =
  | { tahap: 'kosong' }
  | { tahap: 'minta'; nama: string } // permintaan terkirim, jawabannya belum pasti
  | Punya
  | { tahap: 'batal'; nomor: number }

export interface Punya {
  tahap: 'punya'
  nomor: number
  versi: number // keadaan yang lebih lama dari ini belum memuat nomornya
  membatalkan?: boolean
}

export type TampilanKarcis =
  | { jenis: 'formulir'; nama: string }
  | { jenis: 'memuat' | 'batal'; nomor: number }
  | (StatusNomor & { nomor: number })

export const namaKarcis = (kode: string) => `antre:karcis:${kode}`

export function bacaKarcis(kode: string): Karcis {
  try {
    const k = JSON.parse(simpanan.ambil(namaKarcis(kode)) ?? 'null')
    if (k?.tahap === 'minta' && typeof k.nama === 'string') return k
    if (k?.tahap === 'punya' && Number.isInteger(k.nomor) && Number.isInteger(k.versi)) return k
    if (k?.tahap === 'batal' && Number.isInteger(k.nomor)) return k
  } catch {
    // Catatan rusak sama dengan tidak ada.
  }
  return { tahap: 'kosong' }
}

export function simpanKarcis<K extends Karcis>(kode: string, karcis: K): K {
  simpanan.simpan(namaKarcis(kode), JSON.stringify(karcis))
  return karcis
}

// Ditolak dengan jelas, jadi server pasti tidak mengubah apa pun.
const ditolak = (e: unknown) => e instanceof GalatApi && e.status >= 400 && e.status < 500

/**
 * Kunci dan catatan permintaan disimpan lebih dulu. Kalau jawabannya hilang,
 * permintaan yang diulang dengan kunci yang sama mendapat nomor yang sama.
 */
export async function ambil(kode: string, nama: string): Promise<{ karcis: Karcis; keadaan: Keadaan }> {
  const kunci = kunciHP(kode)
  simpanKarcis(kode, { tahap: 'minta', nama })
  try {
    const { nomor, keadaan } = await ambilNomor(kode, kunci, nama)
    return { karcis: simpanKarcis(kode, { tahap: 'punya', nomor, versi: keadaan.versi }), keadaan }
  } catch (e) {
    if (ditolak(e)) simpanKarcis(kode, { tahap: 'kosong' })
    throw e
  }
}

export async function batal(kode: string, karcis: Punya): Promise<{ karcis: Karcis; keadaan: Keadaan }> {
  // Ditandai dulu, karena siaran bisa tiba sebelum jawaban.
  simpanKarcis(kode, { ...karcis, membatalkan: true })
  try {
    const keadaan = await batalkan(kode, kunciHP(kode), karcis.nomor)
    return { karcis: simpanKarcis(kode, { tahap: 'batal', nomor: karcis.nomor }), keadaan }
  } catch (e) {
    if (ditolak(e)) simpanKarcis(kode, karcis)
    throw e
  }
}

/** Kunci lama sudah terikat pada nomor lama, jadi nomor baru memerlukan kunci baru. */
export function mulaiLagi(kode: string): Karcis {
  gantiKunciHP(kode)
  return simpanKarcis(kode, { tahap: 'kosong' })
}

export function tampilanKarcis(karcis: Karcis, k: Keadaan | null): TampilanKarcis {
  if (karcis.tahap === 'kosong') return { jenis: 'formulir', nama: '' }
  if (karcis.tahap === 'minta') return { jenis: 'formulir', nama: karcis.nama }
  const { nomor } = karcis
  if (karcis.tahap === 'batal') return { jenis: 'batal', nomor }
  if (!k || k.versi < karcis.versi) return { jenis: 'memuat', nomor }
  const status = statusNomor(k, nomor)
  if (status.jenis === 'selesai' && karcis.membatalkan) return { jenis: 'batal', nomor }
  return { ...status, nomor }
}
