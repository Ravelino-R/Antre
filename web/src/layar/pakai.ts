import { useCallback, useEffect, useState } from 'react'
import type { Keadaan } from '../lib/api.ts'
import { buatGerbang } from '../lib/aksi.ts'
import { lebihBaru, sambung, type KabarSambungan } from '../lib/langsung.ts'

/** Keadaan terakhir beserta saat tibanya menurut performance.now(). */
export interface Kiriman {
  keadaan: Keadaan
  tiba: number
}

/** Mengikuti satu barbershop. `pakai` menerima keadaan dari jawaban aksi, `kabari` status akhir dari galatnya. */
export function useAntrean(kode: string) {
  const [kiriman, setKiriman] = useState<Kiriman | null>(null)
  const [sambungan, kabari] = useState<KabarSambungan>('menyambung')
  const pakai = useCallback((keadaan: Keadaan) => {
    const tiba = performance.now()
    setKiriman((lama) => (lebihBaru(keadaan, lama?.keadaan ?? null) ? { keadaan, tiba } : lama))
  }, [])
  useEffect(() => sambung(kode, pakai, kabari), [kode, pakai])
  return { kiriman, sambungan, pakai, kabari }
}

export function useJudul(judul: string) {
  useEffect(() => {
    document.title = judul
  }, [judul])
}

/** performance.now() yang diperbarui berkala, untuk hitungan mundur. */
export function useKini(jedaMs = 15_000): number {
  const [kini, setKini] = useState(() => performance.now())
  useEffect(() => {
    const t = setInterval(() => setKini(performance.now()), jedaMs)
    return () => clearInterval(t)
  }, [jedaMs])
  return kini
}

export function useGerbang() {
  const [sibuk, setSibuk] = useState<ReadonlySet<string>>(() => new Set())
  const [gerbang] = useState(() => buatGerbang(setSibuk))
  return { sibuk, gerbang }
}

/** true setelah `ms` berlalu selama `aktif`. */
export function useSetelah(aktif: boolean, ms: number): boolean {
  const [lewat, setLewat] = useState(false)
  useEffect(() => {
    if (!aktif) return
    const t = setTimeout(() => setLewat(true), ms)
    return () => {
      clearTimeout(t)
      setLewat(false)
    }
  }, [aktif, ms])
  return aktif && lewat
}
