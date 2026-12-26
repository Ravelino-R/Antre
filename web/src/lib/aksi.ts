export type Gerbang = (kunci: string, aksi: () => Promise<void>) => Promise<void>

/**
 * Menjalankan satu aksi per kunci. Kunci tetap tertahan paling sedikit `minMs`,
 * karena tombol bisa berganti arti ("Panggil" menjadi "Selesai") sebelum ketukan
 * kedua dari ketuk ganda sampai.
 */
export function buatGerbang(kabar: (sibuk: ReadonlySet<string>) => void, minMs = 600): Gerbang {
  const sibuk = new Set<string>()
  return async (kunci, aksi) => {
    if (sibuk.has(kunci)) return
    sibuk.add(kunci)
    kabar(new Set(sibuk))
    const jeda = new Promise((lanjut) => setTimeout(lanjut, minMs))
    try {
      await aksi()
    } finally {
      await jeda
      sibuk.delete(kunci)
      kabar(new Set(sibuk))
    }
  }
}
