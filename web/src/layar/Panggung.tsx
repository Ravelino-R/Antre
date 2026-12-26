import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ambil, mulai, panduan, panggil, selesai } from '../lib/simulasi.ts'
import { label, statusNomor } from '../lib/tampil.ts'
import { Karcis, Orang, Tombol, TombolBunyi } from './bagian.tsx'
import { useBunyi, useGerbang, useGeser, useTahanGeser } from './pakai.ts'
import { PapanTV } from './PapanTV.tsx'
import { karcisLepas, Posisi } from './Pelanggan.tsx'
import { Baris } from './TukangCukur.tsx'

// Nama contohnya sama dengan yang dibuat server.
const NAMA: Record<number, string> = { 11: 'Bang Jago', 12: 'Si Kribo', 13: 'Mas Poni', 14: 'Om Klimis' }

/** HP, TV, dan tukang cukur yang bisa dimainkan. Semuanya di browser, tidak pernah memanggil server. */
export function Panggung() {
  const [s, setS] = useState(mulai)
  const { nyala, bunyi } = useBunyi()
  const { sibuk, gerbang } = useGerbang()
  const judul = useRef<HTMLHeadingElement>(null)
  const meja = useRef<HTMLElement>(null)
  const permainan = useRef(0) // karcis yang masih lepas saat permainannya diganti tidak jadi diambil
  useEffect(() => () => void permainan.current++, [])
  useTahanGeser(meja, gerbang) // di layar sempit, panel ini naik saat karcis diambil
  useGeser(meja, s.keadaan.versi)

  const { keadaan, saya, baru } = s
  const t = saya === null ? null : { ...statusNomor(keadaan, saya), nomor: saya }
  const berikutnya = keadaan.menunggu.at(0)

  const tarik = () =>
    gerbang('hp', async () => {
      const ini = permainan.current
      await karcisLepas()
      if (ini !== permainan.current) return
      flushSync(() => setS(ambil))
      // Karcisnya hilang; fokusnya pindah ke posisi pengunjung.
      if (document.activeElement === document.body) judul.current?.focus()
    })

  const tekan = (kursi: number, tombol: string) =>
    gerbang(
      `kursi-${kursi}`,
      async () => {
        const lanjut = keadaan.kursi[kursi - 1].nomor === null ? panggil(s, kursi) : selesai(s, kursi)
        setS(lanjut)
        if (lanjut.baru === baru) return
        bunyi.panggil()
        if (lanjut.baru?.nomor === saya) navigator.vibrate?.([80, 60, 80])
      },
      tombol,
    )

  return (
    <section className="simulasi" aria-labelledby="simulasi">
      <p id="simulasi" className="redup">
        Simulasi, tanpa server
      </p>
      <div className="pandu">
        <p role="status">{panduan(s)}</p>
        <Tombol
          gaya="tipis"
          onClick={() => {
            permainan.current++
            setS(mulai())
          }}
        >
          Ulangi
        </Tombol>
      </div>
      <div className="panggung">
        <section className="lembar panel-tv" aria-labelledby="panel-tv">
          <div className="atas">
            <h2 id="panel-tv">TV ruang tunggu</h2>
            <TombolBunyi nyala={nyala} onClick={bunyi.alih} />
          </div>
          <PapanTV keadaan={keadaan} baru={baru ? [baru] : []} Judul="h3" />
        </section>
        <section className={t?.jenis === 'dipanggil' ? 'hp nyala' : 'hp'} aria-labelledby="panel-hp">
          <div className="banjir" />
          <h2 id="panel-hp">HP pelanggan</h2>
          {t ? (
            <Posisi t={t} keadaan={keadaan} judul={judul} Judul="h3" />
          ) : (
            <Karcis sibuk={sibuk.has('hp')} onAmbil={tarik} />
          )}
        </section>
        <section className="lembar panel-tukang" aria-labelledby="panel-tukang" ref={meja}>
          <h2 id="panel-tukang">Tukang cukur</h2>
          {keadaan.kursi.map(({ kursi, nomor }) => {
            const tombol = `kursi-${kursi}:${nomor === null ? 'panggil' : `selesai-${nomor}`}`
            return (
              <Baris key={kursi} kursi={kursi} nomor={nomor} nama={nomor === saya ? 'Anda' : NAMA[nomor ?? 0]} Judul="h3">
                <Tombol
                  gaya={nomor === null ? 'utama' : undefined}
                  sibuk={sibuk.has(`kursi-${kursi}`)}
                  nonaktif={nomor === null && !berikutnya}
                  data-tombol={tombol}
                  onClick={() => tekan(kursi, tombol)}
                >
                  {nomor !== null ? 'Selesai' : berikutnya ? `Panggil ${label(berikutnya.nomor)}` : 'Panggil'}
                </Tombol>
              </Baris>
            )
          })}
          {berikutnya ? (
            <ul className="jalur" aria-label="Menunggu">
              {keadaan.menunggu.map(({ nomor }) => (
                <li key={nomor}>
                  <Orang nomor={nomor} saya={nomor === saya} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="sepi redup">Belum ada yang menunggu.</p>
          )}
        </section>
      </div>
    </section>
  )
}
