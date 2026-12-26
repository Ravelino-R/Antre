import { useEffect, useRef, useState } from 'react'
import { bukaDemo, contohKe } from '../lib/demo.ts'
import { bangunkan } from '../lib/langsung.ts'
import { Tombol } from './bagian.tsx'
import { useGerbang, useJudul, useSetelah } from './pakai.ts'
import { PapanTV } from './PapanTV.tsx'

export function Beranda() {
  useJudul('Antre, antrean barbershop dari HP')
  const [server, setServer] = useState<'menunggu' | 'siap' | 'istirahat'>('menunggu')
  const [galat, setGalat] = useState('')
  const { sibuk, gerbang } = useGerbang()
  const bangun = useRef<Promise<boolean>>(null)
  // Server yang sudah bangun menjawab lebih cepat dari ini, jadi tidak ada yang berkedip.
  const menunggu = useSetelah(server === 'menunggu', 400)
  const membuka = sibuk.has('demo')
  const lamaMembuka = useSetelah(membuka, 400)

  function bangunkanServer() {
    const ini = (bangun.current = bangunkan())
    setServer('menunggu')
    void ini.then((ya) => {
      if (bangun.current === ini) setServer(ya ? 'siap' : 'istirahat')
    })
  }
  useEffect(() => {
    bangunkanServer()
    return () => {
      bangun.current = null
    }
  }, [])

  const cobaDemo = () =>
    gerbang('demo', async () => {
      setGalat('')
      // Server bisa tidur lagi kalau halaman ini lama terbuka.
      if (server === 'siap') bangunkanServer()
      try {
        const kode = await bukaDemo(bangun.current!)
        // Pengunjung bisa sudah pindah halaman selama menunggu.
        if (kode && bangun.current) location.hash = `#/t/${kode}`
      } catch (e) {
        setGalat((e as Error).message)
      }
    })

  const istirahat = server === 'istirahat'
  let kabar = ''
  if (istirahat) kabar = 'Demo sedang istirahat'
  else if (menunggu) kabar = 'Menyiapkan demo, biasanya beberapa detik'
  else if (lamaMembuka) kabar = 'Membuka demo'

  return (
    <main className="beranda">
      <div className="pembuka">
        <p className="merek">Antre</p>
        <h1>Ambil nomor dari HP, datang saat dipanggil</h1>
        <p>
          Demo antrean barbershop. Pelanggan boleh pergi dulu, karena nomor di HP dan TV langsung berubah saat tukang
          cukur memanggil.
        </p>
        <div className="mulai">
          <Tombol gaya="utama" sibuk={!istirahat && membuka} onClick={istirahat ? bangunkanServer : cobaDemo}>
            {istirahat ? 'Coba lagi' : 'Coba demo'}
          </Tombol>
          <div role="status">
            {kabar && <p className="kabar">{kabar}</p>}
            {istirahat && <p>Servernya belum menjawab. Coba lagi beberapa menit lagi.</p>}
            {!istirahat && menunggu && membuka && <p>Demo terbuka sendiri begitu siap.</p>}
          </div>
          {galat && (
            <p className="galat" role="alert">
              {galat}
            </p>
          )}
          {!kabar && !galat && <p>Ini hanya demo, tanpa akun. Demo berakhir setelah 24 jam.</p>}
        </div>
      </div>
      <Contoh bergerak={menunggu} />
      <section className="lembar langkah">
        <h2>Cara mencoba</h2>
        <ol>
          <li>Tekan “Coba demo”. Layar tukang cukur terbuka, dan sudah ada yang menunggu.</li>
          <li>Buka layar TV di tab kedua, lalu pindai kode QR dengan HP untuk mengambil nomor.</li>
          <li>Panggil nomor dari layar tukang cukur, lalu lihat HP dan TV berubah.</li>
        </ol>
      </section>
      <p>
        <a href="https://github.com/Ravelino-R/Antre">Lihat kode sumbernya di GitHub</a>
      </p>
    </main>
  )
}

/** Selalu tampil, supaya tata letak tidak bergeser; bergerak hanya selama menunggu server. */
function Contoh({ bergerak }: { bergerak: boolean }) {
  const [langkah, setLangkah] = useState(0)
  useEffect(() => {
    if (!bergerak || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => setLangkah((i) => i + 1), 2_500)
    return () => clearInterval(t)
  }, [bergerak])
  const { keadaan, baru } = contohKe(langkah)
  return (
    <figure className="contoh">
      <div aria-hidden="true">
        <PapanTV keadaan={keadaan} baru={[baru]} />
      </div>
      <figcaption>Contoh layar TV di ruang tunggu</figcaption>
    </figure>
  )
}
