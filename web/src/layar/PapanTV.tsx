import { Fragment, type ReactNode } from 'react'
import type { Keadaan } from '../lib/api.ts'
import { label, type Panggilan } from '../lib/tampil.ts'

const MAKS_BERIKUTNYA = 4

/** Papan nomor tanpa sambungan, dipakai layar TV dan contoh di beranda. Ukurannya mengikuti wadahnya. */
export function PapanTV({ keadaan, baru, children }: { keadaan: Keadaan; baru: Panggilan[]; children?: ReactNode }) {
  const buka = keadaan.kursi.filter((c) => c.buka)
  const berikutnya = keadaan.menunggu.slice(0, MAKS_BERIKUTNYA).map((t) => label(t.nomor))
  return (
    <div className="papan">
      <div className="papan-isi">
        <div className="papan-kursi" data-banyak={buka.length}>
          {buka.length === 0 && <p className="papan-tutup">Belum ada kursi yang dibuka</p>}
          {buka.map(({ kursi, nomor }) => {
            const dipanggil = baru.some((p) => p.kursi === kursi && p.nomor === nomor)
            return (
              <section key={kursi} className={dipanggil ? 'papan-lembar dipanggil' : 'papan-lembar'}>
                <h2>Kursi {kursi}</h2>
                <p key={nomor} className={nomor === null ? 'papan-kosong' : 'papan-nomor'}>
                  {nomor === null ? 'Kosong' : label(nomor)}
                </p>
              </section>
            )
          })}
        </div>
        <div className="papan-kaki">
          {children}
          <p className="papan-berikutnya">
            {berikutnya.length > 0 ? 'Berikutnya' : 'Belum ada yang menunggu'}
            {berikutnya.map((n, i) => (
              <Fragment key={n}>
                {i > 0 ? ', ' : ' '}
                <span className="utuh">{n}</span>
              </Fragment>
            ))}
          </p>
        </div>
      </div>
    </div>
  )
}
