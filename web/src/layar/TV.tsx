import { useEffect, useState } from 'react'
import type { Keadaan } from '../lib/api.ts'
import { buatBunyi } from '../lib/bunyi.ts'
import type { KabarSambungan } from '../lib/langsung.ts'
import { alamatLayar } from '../lib/rute.ts'
import { label, panggilanBaru, type Panggilan } from '../lib/tampil.ts'
import { Pengganti, QR, Sambungan, Tombol } from './bagian.tsx'
import { useAntrean, useJudul } from './pakai.ts'
import { PapanTV } from './PapanTV.tsx'

export function TV({ kode }: { kode: string }) {
  const { kiriman, sambungan } = useAntrean(kode)
  if (!kiriman || sambungan === 'berakhir') return <Pengganti status={sambungan} />
  return <Papan kode={kode} keadaan={kiriman.keadaan} sambungan={sambungan} />
}

function Papan({ kode, keadaan, sambungan }: { kode: string; keadaan: Keadaan; sambungan: KabarSambungan }) {
  useJudul('Layar TV - Antre')
  const [lalu, setLalu] = useState<Keadaan | null>(null)
  const [panggilan, setPanggilan] = useState<{ ke: number; daftar: Panggilan[] }>({ ke: 0, daftar: [] })
  if (keadaan !== lalu) {
    setLalu(keadaan)
    const daftar = panggilanBaru(lalu, keadaan)
    if (daftar.length > 0) setPanggilan({ ke: panggilan.ke + 1, daftar })
  }
  const [bersuara, setBersuara] = useState(false)
  const [bunyi] = useState(() => buatBunyi(setBersuara))
  useEffect(() => {
    if (panggilan.ke > 0) bunyi.panggil()
  }, [panggilan.ke, bunyi])
  return (
    <main className="tv">
      <header className="atas">
        <h1>Barbershop contoh</h1>
        <Sambungan status={sambungan} />
        <Tombol gaya="tipis" onClick={bunyi.alih}>
          {bersuara ? 'Matikan bunyi' : 'Nyalakan bunyi'}
        </Tombol>
      </header>
      {/* key membuat panggilan ulang nomor yang sama tetap diumumkan. */}
      <div className="tersembunyi" aria-live="assertive">
        <p key={panggilan.ke}>
          {panggilan.daftar.map((p) => `Nomor ${label(p.nomor)}, silakan ke kursi ${p.kursi}.`).join(' ')}
        </p>
      </div>
      <PapanTV keadaan={keadaan} baru={panggilan.daftar}>
        <QR isi={alamatLayar('a', kode)} keterangan="Kode QR untuk mengambil nomor dari HP" />
        <p className="papan-ajakan">Ambil nomor dari HP</p>
      </PapanTV>
    </main>
  )
}
