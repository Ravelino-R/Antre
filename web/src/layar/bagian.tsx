import { useMemo, type ComponentProps, type ReactNode } from 'react'
import { encode } from 'uqr'
import type { KabarSambungan } from '../lib/langsung.ts'
import { useJudul, useSetelah } from './pakai.ts'

/**
 * `nonaktif`: belum bisa dipakai. `sibuk`: baru ditekan, tampak tetap tertekan.
 * Keduanya tetap bisa difokus, jadi fokus tidak hilang saat permintaan berjalan.
 */
export function Tombol({
  utama,
  nonaktif,
  sibuk,
  onClick,
  ...sisa
}: Omit<ComponentProps<'button'>, 'disabled' | 'className'> & { utama?: boolean; nonaktif?: boolean; sibuk?: boolean }) {
  return (
    <button
      type="button"
      {...sisa}
      className={utama ? 'tombol utama' : 'tombol'}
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
