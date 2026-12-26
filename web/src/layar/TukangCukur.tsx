import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { aturKursi, daftarNama, GalatApi, lewati, panggil, selesai, type Keadaan } from '../lib/api.ts'
import { alamatLayar } from '../lib/rute.ts'
import { bacaKunciTukang } from '../lib/simpanan.ts'
import { label, tanpaNama } from '../lib/tampil.ts'
import { Pengganti, Pesan, QR, Sambungan, Tombol } from './bagian.tsx'
import { Nomor } from './Nomor.tsx'
import { useAntrean, useGerbang, useGeser, useJudul, useTahanGeser } from './pakai.ts'

const MAKS_TUNGGU = 12 // selebihnya dibuka dengan satu tombol, supaya daftar di bawahnya tetap terjangkau

const KunciSalah = () => (
  <Pesan judul="Kunci layar ini tidak cocok" tautan="Coba demo">
    <p>Kunci yang tersimpan di browser ini rusak atau bukan milik demo ini. Buat demo baru untuk mencoba lagi.</p>
  </Pesan>
)

export function TukangCukur({ kode }: { kode: string }) {
  const [kunci] = useState(() => bacaKunciTukang(kode))
  if (kunci.jenis === 'ada') return <Meja kode={kode} kunci={kunci.kunci} />
  if (kunci.jenis === 'rusak') return <KunciSalah />
  return (
    <Pesan judul="Layar tukang cukur" tautan="Coba demo">
      <p>Layar ini hanya bisa dipakai di browser yang membuat demonya.</p>
    </Pesan>
  )
}

/** Nama diminta terpisah. Kalau gagal, layar tetap jalan dan mencoba lagi pada keadaan berikutnya. */
function useNama(kode: string, kunci: string, keadaan: Keadaan | null, tolak: () => void) {
  const [nama, setNama] = useState<Record<number, string>>({})
  const [sudah, setSudah] = useState<ReadonlySet<number>>(() => new Set())
  useEffect(() => {
    if (!keadaan) return
    const baru = tanpaNama(keadaan, sudah)
    if (baru.length === 0) return
    let berlaku = true
    daftarNama(kode, kunci).then(
      (n) => {
        if (!berlaku) return
        setNama(n)
        setSudah(new Set([...sudah, ...baru]))
      },
      (e) => {
        if (berlaku && e instanceof GalatApi && e.status === 401) tolak()
      },
    )
    return () => {
      berlaku = false
    }
  }, [kode, kunci, keadaan, sudah, tolak])
  return nama
}

/** Satu kursi beserta tombolnya (`children`), dipakai juga oleh simulasi di beranda. */
export function Baris({
  kursi,
  nomor,
  nama,
  Judul = 'h2',
  children,
}: {
  kursi: number
  nomor: number | null
  nama?: string
  Judul?: 'h2' | 'h3'
  children: ReactNode
}) {
  return (
    <section className="baris" aria-labelledby={`kursi-${kursi}`}>
      <Judul id={`kursi-${kursi}`}>Kursi {kursi}</Judul>
      <p className="isi">
        <span data-n={nomor ?? undefined}>
          <Nomor nomor={nomor} />
        </span>
        {nomor !== null && <span className="nama">{nama}</span>}
      </p>
      {children}
    </section>
  )
}

function Meja({ kode, kunci }: { kode: string; kunci: string }) {
  useJudul('Layar tukang cukur - Antre')
  const { kiriman, sambungan, pakai, kabari } = useAntrean(kode)
  const [kunciSalah, setKunciSalah] = useState(false)
  const tolak = useCallback(() => setKunciSalah(true), [])
  const nama = useNama(kode, kunci, kiriman?.keadaan ?? null, tolak)
  const [galat, setGalat] = useState<{ tempat: string; pesan: string } | null>(null)
  const { sibuk, gerbang } = useGerbang()
  const wadah = useRef<HTMLElement>(null)
  const periksaGeser = useTahanGeser(wadah, gerbang)
  useGeser(wadah, kiriman?.keadaan.versi)
  const [semua, setSemua] = useState(false)
  // Di HP tombol memanggil lebih penting; di layar lebar keduanya muat.
  const [tautan, setTautan] = useState(() => matchMedia('(min-width: 50rem)').matches)

  if (kunciSalah) return <KunciSalah />
  if (!kiriman || sambungan === 'berakhir') return <Pengganti status={sambungan} />

  const { keadaan } = kiriman
  const buka = keadaan.kursi.filter((c) => c.buka)
  const tutup = keadaan.kursi.filter((c) => !c.buka)
  const kosong = buka.find((c) => c.nomor === null)
  const berikutnya = keadaan.menunggu.at(0)
  const sisa = keadaan.menunggu.length - MAKS_TUNGGU

  // `tempat` adalah kunci gerbang dan letak pesan galat. `fokus` dipakai kalau tombolnya hilang.
  // `tombol` sama dengan data-tombol dan menyebut aksinya, jadi tombol yang berganti arti dianggap baru.
  const jalankan = (tempat: string, tombol: string, fokus: string, aksi: () => Promise<Keadaan>) => {
    const kerjakan = async () => {
      setGalat(null)
      try {
        const k = await aksi()
        flushSync(() => pakai(k))
        if (document.activeElement === document.body) {
          document.getElementById(fokus)?.focus()
          periksaGeser() // fokus bisa menggulir halaman
        }
      } catch (e) {
        if (e instanceof GalatApi && e.status === 401) setKunciSalah(true)
        else if (e instanceof GalatApi && (e.status === 410 || e.status === 404)) kabari('berakhir')
        else setGalat({ tempat, pesan: (e as Error).message })
      }
    }
    void gerbang(tempat, kerjakan, tombol)
  }
  const pesanGalat = (tempat: string) =>
    galat?.tempat === tempat && (
      <p className="galat" role="alert">
        {galat.pesan}
      </p>
    )

  return (
    <main className="meja" ref={wadah}>
      <header className="atas">
        <h1>Barbershop contoh</h1>
        <Sambungan status={sambungan} />
        <Tombol gaya="tipis" aria-expanded={tautan} aria-controls="tautan" onClick={() => setTautan(!tautan)}>
          Tautan dan QR
        </Tombol>
      </header>

      <section id="tautan" className="lembar tautan" hidden={!tautan} aria-label="Tautan dan QR">
        <div>
          <QR isi={alamatLayar('a', kode)} keterangan="Kode QR layar pelanggan" />
          <div>
            <h2>Pelanggan</h2>
            <p>Pindai dengan HP untuk mengambil nomor.</p>
            <a href={alamatLayar('a', kode)} target="_blank" rel="noopener">
              Buka layar pelanggan
            </a>
          </div>
        </div>
        <div>
          <QR isi={alamatLayar('tv', kode)} keterangan="Kode QR layar TV" />
          <div>
            <h2>TV ruang tunggu</h2>
            <p>Buka di tab kedua atau di perangkat lain.</p>
            <a href={alamatLayar('tv', kode)} target="_blank" rel="noopener">
              Buka layar TV
            </a>
          </div>
        </div>
      </section>

      <div className="lembar">
        {buka.length === 0 && <p>Semua kursi tutup. Buka satu kursi untuk mulai memanggil.</p>}
        {buka.map(({ kursi, nomor }) => {
          const tempat = `kursi-${kursi}`
          const utama = `utama-${kursi}`
          const sedang = sibuk.has(tempat)
          return (
            <Baris key={kursi} kursi={kursi} nomor={nomor} nama={nama[nomor ?? 0]}>
              {/* key membuat tombol di tempat yang sama tetap elemen yang sama, jadi fokusnya bertahan. */}
              {nomor === null ? (
                <div className="sepasang" key="tombol">
                  <Tombol
                    key="utama"
                    id={utama}
                    gaya="utama"
                    sibuk={sedang}
                    nonaktif={!berikutnya}
                    data-tombol={`${tempat}:panggil`}
                    onClick={() => jalankan(tempat, `${tempat}:panggil`, utama, () => panggil(kode, kunci, kursi))}
                  >
                    {berikutnya ? `Panggil ${label(berikutnya.nomor)}` : 'Panggil'}
                  </Tombol>
                  {buka.length > 1 && (
                    <Tombol
                      key="kedua"
                      gaya="tipis"
                      sibuk={sedang}
                      data-tombol={`${tempat}:tutup`}
                      onClick={() =>
                        jalankan(tempat, `${tempat}:tutup`, `buka-${kursi}`,
                          () => aturKursi(kode, kunci, kursi, false)
                        )
                      }
                    >
                      Tutup kursi
                    </Tombol>
                  )}
                </div>
              ) : (
                <div className="sepasang" key="tombol">
                  <Tombol
                    key="utama"
                    id={utama}
                    sibuk={sedang}
                    data-tombol={`${tempat}:selesai-${nomor}`}
                    onClick={() =>
                      jalankan(tempat, `${tempat}:selesai-${nomor}`, utama,
                        () => selesai(kode, kunci, nomor)
                      )
                    }
                  >
                    Selesai
                  </Tombol>
                  <Tombol
                    key="kedua"
                    gaya="tipis"
                    sibuk={sedang}
                    data-tombol={`${tempat}:lewati-${nomor}`}
                    onClick={() =>
                      jalankan(tempat, `${tempat}:lewati-${nomor}`, utama,
                        () => lewati(kode, kunci, nomor)
                      )
                    }
                  >
                    Lewati
                  </Tombol>
                </div>
              )}
              {pesanGalat(tempat)}
            </Baris>
          )
        })}
        {tutup.length > 0 && (
          <div className="tutup">
            {tutup.map(({ kursi }) => (
              <Tombol
                key={kursi}
                id={`buka-${kursi}`}
                gaya="tipis"
                sibuk={sibuk.has('buka')}
                data-tombol={`buka-${kursi}`}
                onClick={() =>
                  jalankan('buka', `buka-${kursi}`, `utama-${kursi}`,
                    () => aturKursi(kode, kunci, kursi, true)
                  )
                }
              >
                Buka kursi {kursi}
              </Tombol>
            ))}
            {pesanGalat('buka')}
          </div>
        )}
      </div>

      <section className="lembar">
        <h2>Menunggu</h2>
        {keadaan.menunggu.length === 0 && <p>Belum ada yang menunggu.</p>}
        <ul className="tunggu">
          {keadaan.menunggu.slice(0, semua ? undefined : MAKS_TUNGGU).map(({ nomor }) => (
            <li key={nomor} className="orang" data-n={nomor}>
              <b>{label(nomor)}</b>
              {nama[nomor] && <span className="nama">{nama[nomor]}</span>}
            </li>
          ))}
        </ul>
        {sisa > 0 && (
          <Tombol gaya="tipis" aria-expanded={semua} onClick={() => setSemua(!semua)}>
            {semua ? 'Ringkas' : `${sisa} lagi`}
          </Tombol>
        )}
      </section>

      {keadaan.dilewati.length > 0 && (
        <section className="lembar">
          <h2>Dilewati</h2>
          {!kosong && <p>Selesaikan satu kursi dulu untuk memanggil ulang.</p>}
          <ul>
            {keadaan.dilewati.map((nomor) => (
              <li key={nomor} className="lewat">
                <b data-n={nomor}>{label(nomor)}</b>
                <span className="nama">{nama[nomor]}</span>
                <Tombol
                  aria-label={`Panggil ulang ${label(nomor)}`}
                  sibuk={sibuk.has('ulang')}
                  nonaktif={!kosong}
                  data-tombol={`ulang-${nomor}`}
                  onClick={() =>
                    kosong &&
                    jalankan('ulang', `ulang-${nomor}`, `utama-${kosong.kursi}`,
                      () => panggil(kode, kunci, kosong.kursi, nomor)
                    )
                  }
                >
                  Panggil ulang
                </Tombol>
              </li>
            ))}
          </ul>
        </section>
      )}
      {pesanGalat('ulang')}
    </main>
  )
}
