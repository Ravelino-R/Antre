import { useEffect, useRef, useSyncExternalStore } from 'react'
import { BarbershopTidakAda, Pesan } from './layar/bagian.tsx'
import { Beranda } from './layar/Beranda.tsx'
import { Pelanggan } from './layar/Pelanggan.tsx'
import { TukangCukur } from './layar/TukangCukur.tsx'
import { TV } from './layar/TV.tsx'
import { bacaRute } from './lib/rute.ts'

function ikutiAlamat(kabari: () => void) {
  addEventListener('hashchange', kabari)
  return () => removeEventListener('hashchange', kabari)
}

export default function App() {
  const hash = useSyncExternalStore(ikutiAlamat, () => location.hash)
  const wadah = useRef<HTMLDivElement>(null)
  const lalu = useRef(hash)
  // Pindah halaman: mulai dari atas, dan pembaca layar ikut pindah.
  useEffect(() => {
    if (lalu.current === hash) return
    lalu.current = hash
    scrollTo(0, 0)
    wadah.current?.focus()
  }, [hash])
  return (
    <div ref={wadah} tabIndex={-1} className="wadah">
      <Layar key={hash} hash={hash} />
    </div>
  )
}

function Layar({ hash }: { hash: string }) {
  const rute = bacaRute(hash)
  switch (rute.layar) {
    case 'beranda':
      return <Beranda />
    case 'pelanggan':
      return <Pelanggan kode={rute.kode} />
    case 'tukang':
      return <TukangCukur kode={rute.kode} />
    case 'tv':
      return <TV kode={rute.kode} />
    case 'kode_salah':
      return <BarbershopTidakAda />
    case 'tidak_ada':
      return <Pesan judul="Halaman tidak ditemukan" tautan="Ke beranda" />
  }
}
