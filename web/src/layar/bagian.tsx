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

const GESER_JARI = 6 // lebih dari ini berarti menarik, bukan mengetuk

/** Karcis di mulut mesin: ditarik, diketuk, atau lewat papan ketik. Lepas selama `sibuk`. */
export function Karcis({ sibuk, onAmbil }: { sibuk: boolean; onAmbil: () => void }) {
  const jari = useRef<{ id: number; x: number; y: number } | null>(null)
  const ditarik = useRef(false)
  const lama = useSetelah(sibuk, 300)

  function akhiri(e: PointerEvent<HTMLButtonElement>, jadi: boolean) {
    if (jari.current?.id !== e.pointerId) return
    const jarak = e.clientY - jari.current.y
    jari.current = null
    e.currentTarget.classList.remove('pegang')
    e.currentTarget.style.removeProperty('--tarik')
    if (jadi && !sibuk && lepas(jarak)) onAmbil()
  }

  return (
    <div className="mesin">
      <div className="celah" />
      <div className="rol">
        <p role="status">{lama && 'Mengambil nomor'}</p>
        <button
          type="button"
          className="karcis"
          aria-label="Ambil nomor"
          aria-disabled={sibuk || undefined}
          data-tombol="ambil"
          onPointerDown={(e) => {
            if (jari.current || e.button !== 0) return
            ditarik.current = false
            if (sibuk) return
            jari.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
            e.currentTarget.setPointerCapture(e.pointerId)
            e.currentTarget.classList.add('pegang')
          }}
          onPointerMove={(e) => {
            if (jari.current?.id !== e.pointerId) return
            const { x, y } = jari.current
            if (Math.hypot(e.clientX - x, e.clientY - y) > GESER_JARI) ditarik.current = true
            e.currentTarget.style.setProperty('--tarik', `${batasiTarik(e.clientY - y)}px`)
          }}
          onPointerUp={(e) => akhiri(e, true)}
          onPointerCancel={(e) => akhiri(e, false)}
          onClick={(e) => {
            // Tarikan mouse juga diakhiri klik. Klik dari papan ketik selalu ber-detail 0.
            if (sibuk || (ditarik.current && e.detail > 0)) return
            onAmbil()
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

const MAKS_DEPAN = 3

/** Yang terdekat di depan, lalu "Anda". Judul di atasnya sudah menyebut jumlahnya. */
export function Jalur({ depan, saya }: { depan: number[]; saya: number }) {
  const wadah = useRef<HTMLDivElement>(null)
  useGeser(wadah)
  const lain = depan.length - MAKS_DEPAN
  return (
    <div className="jalur" ref={wadah} aria-hidden="true">
      {lain > 0 && <span>+{lain}</span>}
      {depan.slice(-MAKS_DEPAN).map((n) => (
        <span key={n} className="orang" data-n={n}>
          {String(n).padStart(3, '0')}
        </span>
      ))}
      <span className="orang saya" data-n={saya}>
        Anda
      </span>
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
