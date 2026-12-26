import { useEffect, useRef, useState } from 'react'
import { bukaDemo } from '../lib/demo.ts'
import { bangunkan } from '../lib/langsung.ts'
import { Tombol } from './bagian.tsx'
import { useGerbang, useJudul, useSetelah } from './pakai.ts'
import { Panggung } from './Panggung.tsx'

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
        <p>Antrean barbershop yang bergerak sendiri di setiap layar.</p>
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
          {!kabar && !galat && <p>Demo sungguhan untuk dua perangkat. Tanpa akun, berakhir setelah 24 jam.</p>}
        </div>
      </div>
      <Panggung />
      <section className="langkah">
        <h2>Demo sungguhan dengan dua perangkat</h2>
        <ol>
          <li>Tekan “Coba demo” di komputer.</li>
          <li>Pindai kode QR pelanggan dengan HP, lalu ambil nomor.</li>
          <li>Panggil nomor Anda dari komputer.</li>
        </ol>
      </section>
      <p>
        <a href="https://github.com/Ravelino-R/Antre">Lihat kode sumbernya di GitHub</a>
      </p>
    </main>
  )
}
