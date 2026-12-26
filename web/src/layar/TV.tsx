import { useState, type ReactNode } from 'react'
import type { Keadaan } from '../lib/api.ts'
import { alamatLayar } from '../lib/rute.ts'
import { label, panggilanBaru, type Panggilan } from '../lib/tampil.ts'
import { Pengganti, QR, Sambungan } from './bagian.tsx'
import { useAntrean, useJudul } from './pakai.ts'
import { PapanTV } from './PapanTV.tsx'

export function TV({ kode }: { kode: string }) {
  const { kiriman, sambungan } = useAntrean(kode)
  if (!kiriman || sambungan === 'berakhir') return <Pengganti status={sambungan} />
  return (
    <Papan kode={kode} keadaan={kiriman.keadaan}>
      <Sambungan status={sambungan} />
    </Papan>
  )
}

function Papan({ kode, keadaan, children }: { kode: string; keadaan: Keadaan; children: ReactNode }) {
  useJudul('Layar TV - Antre')
  const [lalu, setLalu] = useState<Keadaan | null>(null)
  const [panggilan, setPanggilan] = useState<{ ke: number; daftar: Panggilan[] }>({ ke: 0, daftar: [] })
  if (keadaan !== lalu) {
    setLalu(keadaan)
    const daftar = panggilanBaru(lalu, keadaan)
    if (daftar.length > 0) setPanggilan({ ke: panggilan.ke + 1, daftar })
  }
  return (
    <main className="tv">
      <h1 className="tersembunyi">Layar TV barbershop contoh</h1>
      {/* key membuat panggilan ulang nomor yang sama tetap diumumkan. */}
      <div className="tersembunyi" aria-live="assertive">
        <p key={panggilan.ke}>
          {panggilan.daftar.map((p) => `Nomor ${label(p.nomor)}, silakan ke kursi ${p.kursi}.`).join(' ')}
        </p>
      </div>
      <PapanTV keadaan={keadaan} baru={panggilan.daftar}>
        <QR isi={alamatLayar('a', kode)} keterangan="Kode QR untuk mengambil nomor dari HP" />
        <div className="papan-ajakan">
          <p>Ambil nomor dari HP</p>
          {children}
        </div>
      </PapanTV>
    </main>
  )
}
