import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Keadaan } from '../lib/api.ts'
import { buatGerbang, yangBergeser, type Gerbang, type Letak } from '../lib/aksi.ts'
import { buatBunyi } from '../lib/bunyi.ts'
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

/**
 * Menahan tombol ber-`data-tombol` yang baru bergeser, dihitung sejak layarnya
 * benar-benar berubah: dari jawaban aksi, siaran, atau nama yang baru tiba.
 * Tombol yang diam tidak tertahan, jadi dua kursi tetap bisa dipanggil berurutan.
 */
export function useTahanGeser(wadah: RefObject<HTMLElement | null>, gerbang: Gerbang) {
  const letak = useRef<Letak | null>(null)
  const gulir = useRef(0)
  useEffect(() => {
    const catat = () => {
      gulir.current = scrollY
    }
    addEventListener('scroll', catat, { passive: true })
    return () => removeEventListener('scroll', catat)
  }, [])
  const periksa = useCallback(() => {
    const tombol = wadah.current?.querySelectorAll<HTMLElement>('[data-tombol]') ?? []
    // offset* tidak terpengaruh efek tombol tertekan.
    const kini = new Map(Array.from(tombol, (e) => [e.dataset.tombol!, { x: e.offsetLeft, y: e.offsetTop }]))
    // Halaman yang memendek bisa tergulir sendiri; saat itu semua tombol ikut bergeser.
    const tergulir = scrollY !== gulir.current
    if (letak.current) gerbang.tahan(tergulir ? kini.keys() : yangBergeser(letak.current, kini))
    letak.current = kini.size > 0 ? kini : null
    gulir.current = scrollY
  }, [wadah, gerbang])
  useLayoutEffect(periksa) // setiap kali layar berubah
  return periksa
}

/** Bunyi panggilan yang mati sejak awal, beserta keadaannya untuk TombolBunyi. */
export function useBunyi() {
  const [nyala, setNyala] = useState(false)
  const [bunyi] = useState(() => buatBunyi(setNyala))
  return { nyala, bunyi }
}

export const gerakMinimal = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Elemen ber-`data-n` meluncur dari letak lamanya, juga kalau nomor itu pindah ke
 * elemen lain. Hanya gambarnya yang bergerak: tata letak dan tombol langsung di
 * tempat akhirnya, dan elemen yang meluncur tidak menerima ketukan (lihat gaya.css).
 * Hanya perubahan `antrean` yang dianimasikan; letak selalu dicatat, juga saat layar
 * diputar, supaya luncuran berikutnya berangkat dari tempat yang terakhir terlihat.
 * Letaknya dihitung dari `wadah`, jadi wadah yang bergeser utuh tidak ikut dianimasikan.
 */
export function useGeser(wadah: RefObject<HTMLElement | null>, antrean: string | number | undefined) {
  const letak = useRef<ReadonlyMap<string, { x: number; y: number; huruf: number }>>(new Map())
  const antreanLalu = useRef(antrean)
  const catat = useCallback(() => {
    const elemen = Array.from(wadah.current?.querySelectorAll<HTMLElement>('[data-n]') ?? [])
    const ukuran = (e: HTMLElement) => parseFloat(getComputedStyle(e).fontSize)
    const { offsetLeft: kiri = 0, offsetTop: atas = 0 } = wadah.current ?? {}
    const kini = new Map(
      elemen.map((e) => [e.dataset.n!, { x: e.offsetLeft - kiri, y: e.offsetTop - atas, huruf: ukuran(e) }]),
    )
    letak.current = kini
    return { elemen, kini }
  }, [wadah])
  useEffect(() => {
    addEventListener('resize', catat)
    return () => removeEventListener('resize', catat)
  }, [catat])
  useLayoutEffect(() => {
    const lama = letak.current
    const { elemen, kini } = catat()
    const berubah = antrean !== antreanLalu.current
    antreanLalu.current = antrean
    if (!berubah || lama.size === 0 || gerakMinimal()) return
    const easing = 'cubic-bezier(0.16, 1, 0.3, 1)'
    for (const e of elemen) {
      const dulu = lama.get(e.dataset.n!)
      const { x, y, huruf } = kini.get(e.dataset.n!)!
      if (!dulu) {
        e.animate([{ opacity: 0, transform: 'translateY(8px)' }, {}], { duration: 320, easing })
      } else if (dulu.x !== x || dulu.y !== y) {
        const dari = `translate(${dulu.x - x}px, ${dulu.y - y}px) scale(${dulu.huruf / huruf})`
        // 'add': geseran yang belum selesai dilanjutkan, tidak melompat.
        e.animate([{ transform: dari }, { transform: 'none' }], { duration: 520, easing, composite: 'add' })
      }
    }
  })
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
