// localStorage bisa ditolak browser. Nilai yang gagal ditulis disimpan di memori,
// jadi nomor tetap bisa dipakai selama halaman terbuka.
const memori = new Map<string, string>()

export const simpanan = {
  ambil(kunci: string): string | null {
    const sementara = memori.get(kunci)
    if (sementara !== undefined) return sementara
    try {
      return localStorage.getItem(kunci)
    } catch {
      return null
    }
  },
  simpan(kunci: string, nilai: string): void {
    try {
      localStorage.setItem(kunci, nilai)
      memori.delete(kunci)
    } catch {
      memori.set(kunci, nilai)
    }
  },
}

// Sama dengan aturan server: 16 sampai 128 karakter ASCII yang bisa dicetak.
const POLA_KUNCI = /^[ -~]{16,128}$/

/** Kunci milik HP ini untuk satu barbershop; dibuat sekali lalu disimpan. */
export function kunciHP(kode: string): string {
  const nama = `antre:hp:${kode}`
  const lama = simpanan.ambil(nama)
  if (lama !== null && POLA_KUNCI.test(lama)) return lama
  return gantiKunciHP(kode)
}

/** Kunci baru untuk nomor berikutnya dari HP yang sama. */
export function gantiKunciHP(kode: string): string {
  const acak = crypto.getRandomValues(new Uint8Array(32))
  const baru = Array.from(acak, (b) => b.toString(16).padStart(2, '0')).join('')
  simpanan.simpan(`antre:hp:${kode}`, baru)
  return baru
}

const namaTukang = (kode: string) => `antre:tukang:${kode}`

export const simpanKunciTukang = (kode: string, kunci: string): void => simpanan.simpan(namaTukang(kode), kunci)

/** Kunci yang bentuknya rusak dibedakan: fetch menolaknya seolah-olah jaringan putus. */
export function bacaKunciTukang(kode: string): { jenis: 'ada'; kunci: string } | { jenis: 'tidak_ada' | 'rusak' } {
  const kunci = simpanan.ambil(namaTukang(kode))
  if (kunci === null) return { jenis: 'tidak_ada' }
  return POLA_KUNCI.test(kunci) ? { jenis: 'ada', kunci } : { jenis: 'rusak' }
}
