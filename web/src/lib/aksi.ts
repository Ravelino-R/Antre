export interface Gerbang {
  /** `tombol` diisi kalau tombolnya bisa bergeser dan ditahan lewat `tahan`. */
  (kunci: string, aksi: () => Promise<void>, tombol?: string): Promise<void>
  /** Mengabaikan ketukan pada tombol-tombol ini selama `minMs` sejak sekarang. */
  tahan(tombol: Iterable<string>): void
}

/**
 * Menjalankan satu aksi per kunci. Kunci tetap tertahan paling sedikit `minMs`,
 * karena tombol bisa berganti arti ("Panggil" menjadi "Selesai") sebelum ketukan
 * kedua dari ketuk ganda sampai. `tahan` melindungi tombol lain yang baru saja
 * bergeser ke bawah jari.
 */
export function buatGerbang(kabar: (sibuk: ReadonlySet<string>) => void, minMs = 600): Gerbang {
  const sibuk = new Set<string>()
  const sampai = new Map<string, number>()
  const jalan = async (kunci: string, aksi: () => Promise<void>, tombol?: string) => {
    if (sibuk.has(kunci)) return
    if (tombol !== undefined && performance.now() < (sampai.get(tombol) ?? 0)) return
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
  const tahan = (tombol: Iterable<string>) => {
    const kini = performance.now()
    for (const [t, batas] of sampai) if (batas <= kini) sampai.delete(t)
    for (const t of tombol) sampai.set(t, kini + minMs)
  }
  return Object.assign(jalan, { tahan })
}

export type Letak = ReadonlyMap<string, { x: number; y: number }>

/** Tombol yang baru muncul atau berpindah tempat. */
export const yangBergeser = (lama: Letak, kini: Letak): string[] =>
  [...kini].flatMap(([tombol, { x, y }]) => {
    const dulu = lama.get(tombol)
    return dulu && dulu.x === x && dulu.y === y ? [] : [tombol]
  })
