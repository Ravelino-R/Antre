import { expect, test } from 'vitest'
import { ambil, mulai, panduan, panggil, selesai, type Simulasi } from './simulasi.ts'
import { statusNomor } from './tampil.ts'

const kursi = (s: Simulasi) => s.keadaan.kursi.map((c) => c.nomor)
const menunggu = (s: Simulasi) => s.keadaan.menunggu.map((t) => t.nomor)
const saya = (s: Simulasi) => statusNomor(s.keadaan, s.saya!)

/** Dimainkan sampai nomor 15 dipanggil di kursi 1; kursi 2 masih berisi 14. */
function sampaiDipanggil() {
  let s = panggil(ambil(mulai()), 2)
  for (const k of [1, 2, 1]) s = panggil(selesai(s, k), k)
  return s
}

test('mulai seperti barbershop contoh di server', () => {
  const s = mulai()
  expect(kursi(s)).toEqual([11, null])
  expect(menunggu(s)).toEqual([12, 13, 14])
  expect(s.saya).toBeNull()
  expect(s.baru).toBeNull()
})

test('ambil memberi 15, dan hanya sekali', () => {
  const s = ambil(mulai())
  expect(s.saya).toBe(15)
  expect(menunggu(s)).toEqual([12, 13, 14, 15])
  expect(ambil(s)).toBe(s)
})

test('panggil mengambil nomor terkecil ke kursi kosong', () => {
  const s = panggil(ambil(mulai()), 2)
  expect(kursi(s)).toEqual([11, 12])
  expect(menunggu(s)).toEqual([13, 14, 15])
  expect(s.baru).toEqual({ kursi: 2, nomor: 12 })
})

test('panggil ditolak kalau kursinya terisi atau tidak ada', () => {
  const s = mulai()
  expect(panggil(s, 1)).toBe(s)
  expect(panggil(s, 3)).toBe(s)
})

test('selesai mengosongkan kursi, dan kursi kosong tidak berubah', () => {
  const s = mulai()
  expect(kursi(selesai(s, 1))).toEqual([null, null])
  expect(selesai(s, 2)).toBe(s)
})

test('antrean dihabiskan sebelum mengambil karcis: panggil ditolak, lalu 15 langsung mendapat giliran', () => {
  let s = mulai()
  for (const k of [2, 1, 2]) s = panggil(selesai(s, k), k)
  s = selesai(selesai(s, 1), 2)
  expect(kursi(s)).toEqual([null, null])
  expect(menunggu(s)).toEqual([])
  expect(panggil(s, 1)).toBe(s)
  expect(panduan(s)).toBe('Antrean kosong. Tarik karcis di HP.')

  s = ambil(s)
  expect(saya(s)).toEqual({ jenis: 'menunggu', didepan: 0, menit: 0 })
  expect(panduan(s)).toBe('Anda berikutnya. Tekan Panggil.')
  expect(saya(panggil(s, 1))).toEqual({ jenis: 'dipanggil', kursi: 1 })
})

// Angkanya sama dengan Perkiraan(25 menit) di server/internal/antrean/perkiraan.go.
test('perkiraan: orang di depan dibagi ke kursi yang paling cepat kosong', () => {
  let s = ambil(mulai())
  const menit = () => s.keadaan.menunggu.map((t) => Date.parse(t.giliran) / 60_000)
  expect(menit()).toEqual([0, 25, 25, 50])
  s = panggil(s, 2)
  expect(menit()).toEqual([25, 25, 50])
  s = selesai(s, 1)
  expect(menit()).toEqual([0, 25, 25])
})

test('panduan mengikuti urutan utama', () => {
  let s = mulai()
  expect(panduan(s)).toBe('Coba di sini. Tarik karcis di HP.')
  s = ambil(s)
  expect(panduan(s)).toBe('Sekarang Anda tukang cukurnya. Tekan Panggil.')
  s = panggil(s, 2)
  expect(panduan(s)).toBe('Kedua kursi terisi. Tekan Selesai.')
  s = sampaiDipanggil()
  expect(panduan(s)).toBe('HP dan TV berubah bersamaan. Tekan Selesai di kursi 1.')
  // Kursi lain tidak mengubah langkah berikutnya.
  expect(panduan(selesai(s, 2))).toBe(panduan(s))
  s = selesai(s, 1)
  expect(saya(s)).toEqual({ jenis: 'selesai' })
  expect(panduan(s)).toBe('Selesai. Tekan Ulangi untuk mencoba lagi.')
})

test('panduan kalau tukang cukur dimainkan lebih dulu', () => {
  expect(panduan(panggil(mulai(), 2))).toBe('TV ikut berubah. Sekarang tarik karcis di HP.')
})

test('main lagi setelah selesai: mulai dari awal, keadaan lama tidak ikut berubah', () => {
  const s = selesai(sampaiDipanggil(), 1)
  const potret = structuredClone(s)
  expect(ambil(s)).toBe(s)
  const lagi = panggil(ambil(mulai()), 2)
  expect(lagi.saya).toBe(15)
  expect(kursi(lagi)).toEqual([11, 12])
  expect(s).toEqual(potret)
})

test('semua urutan sampai habis: panduan selalu menyebut aksi yang jalan, nomor tidak ganda atau kembali', () => {
  /** Aksi yang disebut panduan. Tanpa nomor kursi, setidaknya satu kursi harus bisa. */
  const disarankan = (s: Simulasi): Simulasi[] => {
    const teks = panduan(s)
    if (/tarik karcis di HP\.$/i.test(teks)) return [ambil(s)]
    if (/Tekan Panggil\.$/.test(teks)) return [panggil(s, 1), panggil(s, 2)]
    if (/Tekan Selesai\.$/.test(teks)) return [selesai(s, 1), selesai(s, 2)]
    const tujuan = /Tekan Selesai di kursi (\d)\.$/.exec(teks)
    if (tujuan) return [selesai(s, Number(tujuan[1]))]
    expect(teks).toBe('Selesai. Tekan Ulangi untuk mencoba lagi.')
    return [mulai()]
  }
  const aksi = [ambil, ...[1, 2].flatMap((k) => [(s: Simulasi) => panggil(s, k), (s: Simulasi) => selesai(s, k)])]
  let akhir = 0
  const jelajahi = (s: Simulasi, sudah: number[]) => {
    const semua = [...kursi(s).filter((n) => n !== null), ...menunggu(s)]
    expect(new Set([...sudah, ...semua]).size).toBe(sudah.length + semua.length)
    expect(disarankan(s).some((baru) => baru !== s)).toBe(true)
    const lanjutan = aksi.map((a) => a(s)).filter((baru) => baru !== s)
    if (lanjutan.length === 0) {
      akhir++
      expect(sudah.toSorted()).toEqual([11, 12, 13, 14, 15])
    }
    for (const baru of lanjutan) {
      expect(baru.keadaan.versi).toBe(s.keadaan.versi + 1)
      const masih = [...kursi(baru), ...menunggu(baru)]
      jelajahi(baru, [...sudah, ...semua.filter((n) => !masih.includes(n))])
    }
  }
  jelajahi(mulai(), [])
  expect(akhir).toBeGreaterThan(0)
})
