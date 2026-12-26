import { label } from '../lib/tampil.ts'

/** Digitnya bergulir saat berganti; strip 0-9 ada di gaya.css. Pembaca layar dan tes memakai teks utuhnya. */
export function Nomor({ nomor }: { nomor: number | null }) {
  const digit = [...String(nomor ?? 0).padStart(3, '0')]
  return (
    <span className={nomor === null ? 'nomor kosong' : 'nomor'}>
      <span className="nomor-teks">{nomor === null ? 'Kosong' : label(nomor)}</span>
      <span className="nomor-digit" aria-hidden="true">
        A-
        {digit.map((d, i) => (
          <span key={i} className="digit">
            <span style={{ transform: `translateY(-${d}em)` }} />
          </span>
        ))}
      </span>
    </span>
  )
}
