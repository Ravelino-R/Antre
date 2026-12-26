// Satu fungsi untuk tiap rute server. Kunci hanya dikirim lewat header, tidak
// pernah lewat alamat.

export interface Kursi {
  kursi: number
  buka: boolean
  nomor: number | null
}

export interface Tunggu {
  nomor: number
  giliran: string // waktu RFC 3339 menurut jam server
}

export interface Keadaan {
  kode: string
  versi: number
  sekarang: string
  berakhir: string
  kursi: Kursi[]
  menunggu: Tunggu[]
  dilewati: number[]
}

export class GalatApi extends Error {
  kode: string
  status: number // 0 kalau server tidak terjangkau

  constructor(kode: string, status: number, pesan: string) {
    super(pesan)
    this.name = 'GalatApi'
    this.kode = kode
    this.status = status
  }
}

// Bawaan lokal hanya terpakai saat pengembangan dan tes: build menolak VITE_API kosong.
export const alamatServer = (): string =>
  (import.meta.env.VITE_API?.trim() || 'http://localhost:8080').replace(/\/+$/, '')

const jalurToko = (kode: string) => `/api/toko/${encodeURIComponent(kode)}`

const galatJaringan = () => new GalatApi('jaringan', 0, 'Server tidak bisa dihubungi.')

const BATAS_MINTA = 15_000

async function minta<T>(
  metode: 'GET' | 'POST' | 'PUT',
  jalur: string,
  { kunci, isi, sinyal }: { kunci?: string; isi?: object; sinyal?: AbortSignal } = {},
): Promise<T> {
  // Batas ini juga mencakup pembacaan isi jawaban.
  const pembatal = new AbortController()
  const batal = () => pembatal.abort()
  if (sinyal?.aborted) batal()
  sinyal?.addEventListener('abort', batal)
  const batas = setTimeout(batal, BATAS_MINTA)
  try {
    return await kirim<T>(metode, jalur, kunci, isi, pembatal.signal)
  } finally {
    clearTimeout(batas)
    sinyal?.removeEventListener('abort', batal)
  }
}

async function kirim<T>(metode: string, jalur: string, kunci?: string, isi?: object, sinyal?: AbortSignal): Promise<T> {
  let jawaban: Response
  try {
    jawaban = await fetch(alamatServer() + jalur, {
      method: metode,
      headers: {
        ...(kunci !== undefined && { Authorization: `Bearer ${kunci}` }),
        ...(isi && { 'Content-Type': 'application/json' }),
      },
      body: isi && JSON.stringify(isi),
      cache: 'no-store',
      signal: sinyal,
    })
  } catch {
    throw galatJaringan()
  }
  if (!jawaban.ok) {
    // Isinya bisa bukan JSON, misalnya halaman 502 dari proxy.
    const g = await jawaban.json().catch(() => null)
    throw new GalatApi(g?.kode ?? 'server', jawaban.status, g?.pesan ?? 'Ada gangguan di server.')
  }
  try {
    return (await jawaban.json()) as T
  } catch {
    throw galatJaringan()
  }
}

export const buatDemo = () => minta<{ kunci: string; keadaan: Keadaan }>('POST', '/api/toko')

export const ambilKeadaan = (kode: string, sinyal?: AbortSignal) =>
  minta<Keadaan>('GET', jalurToko(kode), { sinyal })

export const ambilNomor = (kode: string, kunciHP: string, nama: string) =>
  minta<{ nomor: number; keadaan: Keadaan }>('POST', `${jalurToko(kode)}/nomor`, { kunci: kunciHP, isi: { nama } })

export const batalkan = (kode: string, kunciHP: string, nomor: number) =>
  minta<Keadaan>('POST', `${jalurToko(kode)}/nomor/${nomor}/batal`, { kunci: kunciHP })

/** Dengan `nomor`, memanggil ulang nomor yang dilewati. */
export const panggil = (kode: string, kunci: string, kursi: number, nomor?: number) =>
  minta<Keadaan>('POST', `${jalurToko(kode)}/kursi/${kursi}/panggil`, {
    kunci,
    isi: nomor === undefined ? undefined : { nomor },
  })

export const selesai = (kode: string, kunci: string, nomor: number) =>
  minta<Keadaan>('POST', `${jalurToko(kode)}/nomor/${nomor}/selesai`, { kunci })

export const lewati = (kode: string, kunci: string, nomor: number) =>
  minta<Keadaan>('POST', `${jalurToko(kode)}/nomor/${nomor}/lewati`, { kunci })

export const aturKursi = (kode: string, kunci: string, kursi: number, buka: boolean) =>
  minta<Keadaan>('PUT', `${jalurToko(kode)}/kursi/${kursi}`, { kunci, isi: { buka } })

/** Nama panggilan per nomor, hanya untuk tukang cukur. */
export const daftarNama = (kode: string, kunci: string) =>
  minta<Record<number, string>>('GET', `${jalurToko(kode)}/nama`, { kunci })
