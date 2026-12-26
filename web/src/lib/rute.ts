export type Rute =
  | { layar: 'beranda' | 'kode_salah' | 'tidak_ada' }
  | { layar: 'pelanggan' | 'tukang' | 'tv'; kode: string }

const LAYAR = { a: 'pelanggan', t: 'tukang', tv: 'tv' } as const

/** Membaca bagian alamat setelah `#`. */
export function bacaRute(hash: string): Rute {
  if (/^(#\/?)?$/.test(hash)) return { layar: 'beranda' }
  const cocok = /^#\/(a|t|tv)\/([^/]+)\/?$/.exec(hash)
  if (!cocok) return { layar: 'tidak_ada' }
  // Sama dengan pola kode di server.
  if (!/^[a-z0-9]{8}$/.test(cocok[2])) return { layar: 'kode_salah' }
  return { layar: LAYAR[cocok[1] as keyof typeof LAYAR], kode: cocok[2] }
}

/** Alamat lengkap untuk tautan dan QR. */
export const alamatLayar = (huruf: keyof typeof LAYAR, kode: string): string =>
  `${location.origin}${location.pathname}#/${huruf}/${kode}`
