import { useEffect, useRef, useState } from 'react'
import { GalatApi } from '../lib/api.ts'
import {
  ambil,
  bacaKarcis,
  batal,
  mulaiLagi,
  namaKarcis,
  simpanKarcis,
  tampilanKarcis,
  type TampilanKarcis,
} from '../lib/karcis.ts'
import { label, sisaMenit, teksTunggu } from '../lib/tampil.ts'
import { Pengganti, Sambungan, Tombol } from './bagian.tsx'
import { useAntrean, useGerbang, useJudul, useKini } from './pakai.ts'

type Bernomor = Exclude<TampilanKarcis, { jenis: 'formulir' }>

function kepala(t: Bernomor): string {
  switch (t.jenis) {
    case 'memuat':
      return 'Memuat posisi Anda'
    case 'menunggu':
      return t.didepan === 0 ? 'Anda berikutnya' : `${t.didepan} orang lagi`
    case 'dipanggil':
      return `Giliran Anda, Kursi ${t.kursi}`
    case 'dilewati':
      return 'Nomor Anda dilewati'
    case 'selesai':
      return 'Sudah selesai'
    case 'batal':
      return 'Nomor dibatalkan'
  }
}

export function Pelanggan({ kode }: { kode: string }) {
  const { kiriman, sambungan, pakai, kabari } = useAntrean(kode)
  const [karcis, setKarcis] = useState(() => bacaKarcis(kode))
  const [galat, setGalat] = useState('')
  const { sibuk, gerbang } = useGerbang()
  const kini = useKini()
  const judul = useRef<HTMLHeadingElement>(null)

  const t = tampilanKarcis(karcis, kiriman?.keadaan ?? null)
  useJudul(`${t.jenis === 'formulir' ? 'Ambil nomor' : kepala(t)} - Antre`)

  const jalankan = (aksi: () => ReturnType<typeof ambil>) =>
    gerbang('hp', async () => {
      setGalat('')
      try {
        const janji = aksi()
        // Catatannya sudah berubah sebelum server menjawab, dan siaran bisa tiba lebih dulu.
        setKarcis(bacaKarcis(kode))
        pakai((await janji).keadaan)
      } catch (e) {
        setGalat((e as Error).message)
        if (e instanceof GalatApi && (e.status === 410 || e.status === 404)) kabari('berakhir')
      }
      setKarcis(bacaKarcis(kode))
    })
  const mintaNomor = (nama: string) => jalankan(() => ambil(kode, nama))

  // Jawaban yang hilang diulang sendiri; kuncinya sama, jadi nomornya juga sama.
  const tertunda = karcis.tahap === 'minta' && sambungan === 'tersambung' ? karcis.nama : null
  useEffect(() => {
    if (tertunda !== null) void mintaNomor(tertunda)
  }, [tertunda])

  // Tab lain di browser yang sama memakai nomor yang sama.
  useEffect(() => {
    const segarkan = (e: StorageEvent) => {
      if (e.key === namaKarcis(kode)) setKarcis(bacaKarcis(kode))
    }
    addEventListener('storage', segarkan)
    return () => removeEventListener('storage', segarkan)
  }, [kode])

  // Nomor yang sempat dipanggil atau dilewati berarti pembatalannya tidak pernah terjadi.
  useEffect(() => {
    if (karcis.tahap !== 'punya' || !karcis.membatalkan) return
    if (t.jenis !== 'dipanggil' && t.jenis !== 'dilewati') return
    setKarcis(simpanKarcis(kode, { tahap: 'punya', nomor: karcis.nomor, versi: karcis.versi }))
  }, [t.jenis, karcis, kode])

  // Tombol yang baru ditekan hilang saat layarnya berganti; fokusnya pindah ke judul.
  // Perubahan dari tukang cukur tidak memindahkan fokus.
  const ditekan = useRef(false)
  useEffect(() => {
    if (ditekan.current && document.activeElement === document.body) judul.current?.focus()
    ditekan.current = false
  }, [t.jenis])

  if (!kiriman || sambungan === 'berakhir') return <Pengganti status={sambungan} />

  const { keadaan, tiba } = kiriman
  const sedang = sibuk.has('hp')
  const pesanGalat = galat && (
    <p className="galat" role="alert">
      {galat}
    </p>
  )
  const atas = (
    <header className="atas">
      <p>Barbershop contoh</p>
      <Sambungan status={sambungan} />
    </header>
  )

  if (t.jenis === 'formulir') {
    const banyak = keadaan.menunggu.length
    return (
      <main className="hp">
        {atas}
        <h1 ref={judul} tabIndex={-1}>
          Ambil nomor
        </h1>
        <p>{banyak === 0 ? 'Belum ada yang menunggu.' : `${banyak} orang sedang menunggu.`}</p>
        <form
          className="lembar"
          onSubmit={(e) => {
            e.preventDefault()
            ditekan.current = true
            void mintaNomor(String(new FormData(e.currentTarget).get('nama') ?? '').trim())
          }}
        >
          <label htmlFor="nama">Nama panggilan</label>
          <input
            id="nama"
            name="nama"
            defaultValue={t.nama}
            maxLength={30}
            autoComplete="off"
            aria-describedby="petunjuk-nama"
          />
          <p id="petunjuk-nama">Pakai nama rekaan, ini demo. Boleh dikosongkan.</p>
          <Tombol type="submit" utama sibuk={sedang}>
            {sedang && !galat ? 'Mengambil nomor' : 'Ambil nomor'}
          </Tombol>
          {pesanGalat}
        </form>
      </main>
    )
  }

  return (
    <main className="hp">
      {atas}
      <div className="karcis">
        <div className={t.jenis === 'dipanggil' ? 'karcis-kertas dipanggil' : 'karcis-kertas'}>
          <p>Nomor Anda</p>
          <p className="nomor">{label(t.nomor)}</p>
        </div>
      </div>
      <div className="posisi">
        <h1 ref={judul} tabIndex={-1} aria-live="polite">
          {kepala(t)}
        </h1>
        {t.jenis === 'menunggu' && (
          <p>
            {keadaan.kursi.some((c) => c.buka)
              ? teksTunggu(sisaMenit(t.menit, tiba, kini))
              : 'Belum ada kursi yang dibuka'}
          </p>
        )}
        {t.jenis === 'dipanggil' && <p>Silakan duduk</p>}
        {t.jenis === 'dilewati' && <p>Temui tukang cukur supaya nomor Anda dipanggil ulang.</p>}
        {t.jenis === 'selesai' && <p>Terima kasih sudah mencoba.</p>}
      </div>
      <div className="bawah">
        {(t.jenis === 'menunggu' || t.jenis === 'dilewati') && (
          <p>Buka lagi halaman ini untuk melihat posisi terbaru.</p>
        )}
        {pesanGalat}
        {t.jenis === 'menunggu' && karcis.tahap === 'punya' && (
          <Tombol
            sibuk={sedang}
            onClick={() => {
              ditekan.current = true
              void jalankan(() => batal(kode, karcis))
            }}
          >
            Batalkan
          </Tombol>
        )}
        {(t.jenis === 'selesai' || t.jenis === 'batal') && (
          <Tombol
            utama
            sibuk={sedang}
            onClick={() => {
              ditekan.current = true
              setGalat('')
              setKarcis(mulaiLagi(kode))
            }}
          >
            Ambil nomor lagi
          </Tombol>
        )}
      </div>
    </main>
  )
}
