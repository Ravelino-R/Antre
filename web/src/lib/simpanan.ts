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
  const acak = crypto.getRandomValues(new Uint8Array(32))
  const baru = Array.from(acak, (b) => b.toString(16).padStart(2, '0')).join('')
  simpanan.simpan(nama, baru)
  return baru
}
