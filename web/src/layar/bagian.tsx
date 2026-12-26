import { useMemo, useRef, type ComponentProps, type PointerEvent, type ReactNode } from 'react'
import { encode } from 'uqr'
import type { KabarSambungan } from '../lib/langsung.ts'
import { batasiTarik, lepas } from '../lib/tarik.ts'
import { useGeser, useJudul, useSetelah } from './pakai.ts'

/**
 * `nonaktif`: belum bisa dipakai. `sibuk`: baru ditekan, tampak tetap tertekan.
 * Keduanya tetap bisa difokus, jadi fokus tidak hilang saat permintaan berjalan.
 */
export function Tombol({
  gaya,
  nonaktif,
  sibuk,
  onClick,
  ...sisa
}: Omit<ComponentProps<'button'>, 'disabled' | 'className'> & {
  gaya?: 'utama' | 'tipis'
  nonaktif?: boolean
  sibuk?: boolean
}) {
  return (
    <button
      type="button"
      {...sisa}
      className={gaya ? `tombol ${gaya}` : 'tombol'}
      aria-disabled={nonaktif || sibuk || undefined}
      data-sibuk={(sibuk && !nonaktif) || undefined}
      onClick={(e) => (nonaktif || sibuk ? e.preventDefault() : onClick?.(e))}
    />
  )
}

export const TombolBunyi = ({ nyala, onClick }: { nyala: boolean; onClick: () => void }) => (
  <Tombol gaya="tipis" onClick={onClick}>
    {nyala ? 'Matikan bunyi' : 'Nyalakan bunyi'}
  </Tombol>
)

export function QR({ isi, keterangan }: { isi: string; keterangan: string }) {
  const { ukuran, jalur } = useMemo(() => {
    const { data, size } = encode(isi, { border: 3, ecc: 'M' })
    const kotak = data.flatMap((baris, y) => baris.flatMap((gelap, x) => (gelap ? `M${x} ${y}h1v1h-1z` : [])))
    return { ukuran: size, jalur: kotak.join('') }
  }, [isi])
  return (
    <svg className="qr" viewBox={`0 0 ${ukuran} ${ukuran}`} role="img" aria-label={keterangan} shapeRendering="crispEdges">
      <path d={jalur} />
    </svg>
  )
}

const GOYAH = 14 // jari yang bergeser lebih dari ini sedang menarik, bukan mengetuk

/** Karcis di mulut mesin: ditarik, diketuk, atau lewat papan ketik. Lepas selama `sibuk`. */
export function Karcis({ sibuk, onAmbil }: { sibuk: boolean; onAmbil: () => void }) {
  const jari = useRef<{ id: number; x: number; y: number; ditarik: boolean } | null>(null)
  const sudahDiurus = useRef(false) // oleh akhiri, jadi klik yang menyusul diabaikan
  const lama = useSetelah(sibuk, 300)

  function akhiri(e: PointerEvent<HTMLButtonElement>, jadi: boolean) {
    if (jari.current?.id !== e.pointerId) return
    const { y, ditarik } = jari.current
    jari.current = null
    sudahDiurus.current = true
    e.currentTarget.classList.remove('pegang')
    e.currentTarget.style.removeProperty('--tarik')
    // Ketukan yang goyah tidak selalu diikuti klik, jadi diterima di sini.
    if (jadi && !sibuk && (!ditarik || lepas(e.clientY - y))) onAmbil()
  }

  return (
    <div className="mesin">
      <div className="celah" />
      <div className="rol">
        <p role="status">{lama && 'Mengambil nomor'}</p>
        <button
          type="button"
          className="karcis"
          aria-label="Tarik karcis, ambil nomor"
          aria-disabled={sibuk || undefined}
          data-tombol="ambil"
          onPointerDown={(e) => {
            if (jari.current || e.button !== 0) return
            sudahDiurus.current = false
            if (sibuk) return
            jari.current = { id: e.pointerId, x: e.clientX, y: e.clientY, ditarik: false }
            e.currentTarget.setPointerCapture(e.pointerId)
            e.currentTarget.classList.add('pegang')
          }}
          onPointerMove={(e) => {
            if (jari.current?.id !== e.pointerId) return
            const { x, y } = jari.current
            if (Math.hypot(e.clientX - x, e.clientY - y) > GOYAH) jari.current.ditarik = true
            e.currentTarget.style.setProperty('--tarik', `${batasiTarik(e.clientY - y)}px`)
          }}
          onPointerUp={(e) => akhiri(e, true)}
          onPointerCancel={(e) => akhiri(e, false)}
          onClick={(e) => {
            // Klik dari papan ketik selalu ber-detail 0.
            const susulan = sudahDiurus.current && e.detail > 0
            sudahDiurus.current = false
            if (!sibuk && !susulan) onAmbil()
          }}
        >
          Tarik karcis
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M10 3v13M4.5 10.5 10 16l5.5-5.5" />
          </svg>
        </button>
      </div>
    </div>
  )
}

export const Orang = ({ nomor, saya }: { nomor: number; saya?: boolean }) => (
  <span className={saya ? 'orang saya' : 'orang'} data-n={nomor}>
    {saya ? 'Anda' : String(nomor).padStart(3, '0')}
  </span>
)

const MAKS_DEPAN = 3

/** Yang terdekat di depan, lalu "Anda". Judul di atasnya sudah menyebut jumlahnya. */
export function Jalur({ depan, saya }: { depan: number[]; saya: number }) {
  const wadah = useRef<HTMLDivElement>(null)
  useGeser(wadah, depan.join())
  const lain = depan.length - MAKS_DEPAN
  return (
    <div className="jalur" ref={wadah} aria-hidden="true">
      {lain > 0 && <span>+{lain}</span>}
      {depan.slice(-MAKS_DEPAN).map((n) => (
        <Orang key={n} nomor={n} />
      ))}
      <Orang nomor={saya} saya />
    </div>
  )
}

/** Ditunda sebentar supaya sambungan yang langsung pulih tidak berkedip. */
export function Sambungan({ status }: { status: KabarSambungan }) {
  const tampil = useSetelah(status === 'menyambung', 800)
  return (
    <p className="sambungan" role="status">
      {tampil && 'Menyambung ulang'}
    </p>
  )
}

export function Memuat() {
  const lama = useSetelah(true, 1_500)
  useJudul('Memuat antrean - Antre')
  return (
    <main className="pesan">
      <h1>Memuat antrean</h1>
      <p role="status">{lama && 'Server sedang bangun, biasanya beberapa detik. Halaman ini terbuka sendiri.'}</p>
    </main>
  )
}

export function Pesan({ judul, children, tautan }: { judul: string; children?: ReactNode; tautan: string }) {
  useJudul(`${judul} - Antre`)
  return (
    <main className="pesan">
      <div className="lembar">
        <h1>{judul}</h1>
        {children}
        <a className="tombol utama" href="#/">
          {tautan}
        </a>
      </div>
    </main>
  )
}

export const BarbershopTidakAda = () => (
  <Pesan judul="Barbershop tidak ditemukan" tautan="Coba demo">
    <p>Periksa lagi alamatnya. Kalau demonya dibuat lebih dari 24 jam lalu, datanya sudah dihapus.</p>
  </Pesan>
)

/** Layar pengganti selama keadaan belum ada atau demonya tidak bisa dipakai lagi. */
export function Pengganti({ status }: { status: KabarSambungan }) {
  if (status === 'tidak_ada') return <BarbershopTidakAda />
  if (status !== 'berakhir') return <Memuat />
  return (
    <Pesan judul="Demo ini sudah berakhir" tautan="Coba demo">
      <p>Setiap demo berakhir setelah 24 jam. Anda bisa membuat yang baru, gratis dan tanpa akun.</p>
    </Pesan>
  )
}
