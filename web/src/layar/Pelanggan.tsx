import { useEffect, useRef, useState, type RefObject } from 'react'
import { GalatApi, type Keadaan } from '../lib/api.ts'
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
import { sisaMenit, teksTunggu } from '../lib/tampil.ts'
import { Jalur, Karcis, Pengganti, Sambungan, Tombol } from './bagian.tsx'
import { Nomor } from './Nomor.tsx'
import { gerakMinimal, useAntrean, useGerbang, useJudul, useKini, useTahanGeser } from './pakai.ts'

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

/** Karcis sempat terlihat lepas, walaupun server menjawab lebih cepat dari geraknya. */
export const karcisLepas = () => new Promise((lanjut) => setTimeout(lanjut, gerakMinimal() ? 0 : 260))

/** Nomor dan posisinya, dipakai juga oleh simulasi di beranda. `judul` untuk memindahkan fokus. */
export function Posisi({
  t,
  keadaan,
  judul,
  Judul = 'h1',
}: {
  t: Bernomor
  keadaan: Keadaan
  judul: RefObject<HTMLHeadingElement | null>
  Judul?: 'h1' | 'h3'
}) {
  return (
    <div className="punya">
      <p className="redup">Nomor Anda</p>
      <p>
        <Nomor nomor={t.nomor} />
      </p>
      <Judul ref={judul} tabIndex={-1} aria-live="polite">
        {kepala(t)}
      </Judul>
      {t.jenis === 'menunggu' && (
        <p className="redup">
          {keadaan.kursi.some((c) => c.buka) ? teksTunggu(t.menit) : 'Belum ada kursi yang dibuka'}
        </p>
      )}
      {t.jenis === 'dipanggil' && <p>Silakan duduk</p>}
      {t.jenis === 'dilewati' && <p>Temui tukang cukur supaya nomor Anda dipanggil ulang.</p>}
      {t.jenis === 'selesai' && <p className="redup">Terima kasih sudah mencoba.</p>}
      {t.jenis === 'menunggu' && (
        <Jalur depan={keadaan.menunggu.slice(0, t.didepan).map((m) => m.nomor)} saya={t.nomor} />
      )}
    </div>
  )
}

export function Pelanggan({ kode }: { kode: string }) {
  const { kiriman, sambungan, pakai, kabari } = useAntrean(kode)
  const [karcis, setKarcis] = useState(() => bacaKarcis(kode))
  const [galat, setGalat] = useState('')
  const { sibuk, gerbang } = useGerbang()
  const kini = useKini()
  const judul = useRef<HTMLHeadingElement>(null)
  const formulir = useRef<HTMLFormElement>(null)
  const wadah = useRef<HTMLElement>(null)
  useTahanGeser(wadah, gerbang) // "Batalkan" bisa muncul di tempat karcis tadi, dan sebaliknya

  const t = tampilanKarcis(karcis, kiriman?.keadaan ?? null)
  useJudul(`${t.jenis === 'formulir' ? 'Ambil nomor' : kepala(t)} - Antre`)

  const jalankan = (aksi: () => ReturnType<typeof ambil>, tombol?: string) =>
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
    }, tombol)
  const mintaNomor = (nama: string, tombol?: string) =>
    jalankan(async () => (await Promise.all([ambil(kode, nama), karcisLepas()]))[0], tombol)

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

  // Hanya saat giliran tiba selagi halaman terbuka; "memuat" berarti halaman baru dibuka.
  const jenisLalu = useRef(t.jenis)
  useEffect(() => {
    const lalu = jenisLalu.current
    jenisLalu.current = t.jenis
    if (t.jenis === 'dipanggil' && lalu !== 'dipanggil' && lalu !== 'memuat') navigator.vibrate?.([80, 60, 80])
  }, [t.jenis])

  if (!kiriman || sambungan === 'berakhir') return <Pengganti status={sambungan} />

  const { keadaan, tiba } = kiriman
  const sedang = sibuk.has('hp')
  const pesanGalat = galat && (
    <p className="galat" role="alert">
      {galat}
    </p>
  )
  return (
    <main className={t.jenis === 'dipanggil' ? 'hp nyala' : 'hp'} ref={wadah}>
      <div className="banjir" />
      <header className="atas">
        <p>Barbershop contoh</p>
        <Sambungan status={sambungan} />
      </header>
      {t.jenis === 'formulir' ? (
        <>
          <h1 ref={judul} tabIndex={-1}>
            Ambil nomor
          </h1>
          <p className="redup">
            {keadaan.menunggu.length === 0
              ? 'Belum ada yang menunggu.'
              : `${keadaan.menunggu.length} orang sedang menunggu.`}
          </p>
          <form
            ref={formulir}
            onSubmit={(e) => {
              e.preventDefault()
              ditekan.current = true
              void mintaNomor(String(new FormData(e.currentTarget).get('nama') ?? '').trim(), 'ambil')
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
            <p id="petunjuk-nama" className="redup">
              Boleh kosong. Pakai nama rekaan, ini demo.
            </p>
            {pesanGalat}
            <Karcis sibuk={sedang && !galat} onAmbil={() => formulir.current?.requestSubmit()} />
          </form>
        </>
      ) : (
        <>
          <Posisi
            t={t.jenis === 'menunggu' ? { ...t, menit: sisaMenit(t.menit, tiba, kini) } : t}
            keadaan={keadaan}
            judul={judul}
          />
          <div className="bawah">
            {(t.jenis === 'menunggu' || t.jenis === 'dilewati') && (
              <p className="redup">Buka lagi halaman ini untuk melihat posisi terbaru.</p>
            )}
            {pesanGalat}
            {t.jenis === 'menunggu' && karcis.tahap === 'punya' && (
              <Tombol
                gaya="tipis"
                sibuk={sedang}
                data-tombol="batalkan"
                onClick={() => {
                  ditekan.current = true
                  void jalankan(() => batal(kode, karcis), 'batalkan')
                }}
              >
                Batalkan
              </Tombol>
            )}
            {(t.jenis === 'selesai' || t.jenis === 'batal') && (
              <Tombol
                gaya="utama"
                sibuk={sedang}
                data-tombol="lagi"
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
        </>
      )}
    </main>
  )
}
