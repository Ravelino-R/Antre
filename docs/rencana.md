# Rencana Kerja Antre

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Demo antrean barbershop online: nomor diambil dari HP, dan layarnya berubah langsung saat tukang cukur memanggil.

**Architecture:** React statis di GitHub Pages memanggil satu server Go di Railway. Setiap perubahan mengunci baris barbershop di PostgreSQL, menaikkan versi, lalu menyiarkan keadaan lengkap lewat Server-Sent Events. Daftar layar tersambung ada di memori; database adalah sumber kebenaran.

**Tech Stack:** Go 1.27.5, `net/http`, `pgx` 5, PostgreSQL 18, React 19, TypeScript, Vite 8, Vitest 5, Playwright, `uqr`.

**Spec:** `docs/rancangan.md`

## Global Constraints

- `go.mod` berisi `go 1.27.5`. Go 1.23.5 di komputer ini mengunduhnya otomatis (sudah dicoba).
- Node: awali perintah dengan `fnm exec --using=default`, dan pakai `npm.cmd` atau `npx.cmd`. CI memakai Node 26.
- Teks antarmuka, nama fungsi, tabel, dan file berbahasa Indonesia.
- Barbershop contoh: 1 sampai 4 kursi, ditolak setelah 24 jam, paling banyak 100 nomor dan 20 layar tersambung. Demo baru: 10 per jam per alamat IP.
- Perkiraan: rata-rata 5 layanan terakhir, dibatasi 5 sampai 60 menit, 25 menit kalau belum ada data, tampil dibulatkan ke 5 menit.
- Nama tidak pernah ada di `Keadaan` atau siaran. Kunci tidak pernah ada di alamat; database hanya menyimpan hash SHA-256-nya.
- `/sehat` tidak menyentuh database, dan tidak ada tugas berkala yang menyentuhnya. Neon memutus sambungan saat tidur, jadi `pgxpool` memakai `MinConns` 0 dan `MaxConnIdleTime` 1 menit.
- Animasi mati untuk `prefers-reduced-motion`; semua kontrol bisa dipakai lewat papan ketik.
- Membuat akun, mengisi rahasia, membuat repo GitHub, dan menerbitkan dilakukan atau disetujui oleh Ravelino.

## Review Focus

1. HP dikunci lalu dibuka lagi: posisi terbaru diambil saat halaman terlihat, bukan posisi lama (Tugas 5 dan 7).
2. Halaman terbuka sampai demo berumur 24 jam: muncul "Demo ini sudah berakhir", bukan sambung ulang tanpa henti (Tugas 4 dan 5).
3. Tautan layar tukang cukur dibuka di browser lain tanpa kunci: penjelasan dan tautan "Coba demo", bukan tombol yang selalu gagal (Tugas 6).
4. Browser menolak `localStorage`: nomor tetap bisa diambil selama halaman terbuka (Tugas 5).
5. Nama berisi HTML, emoji, atau sangat panjang: dipangkas ke 30 karakter dan tampil sebagai teks (Tugas 3 dan 6).

## Susunan file

| File | Tanggung jawab |
|---|---|
| `server/main.go` | Membaca lingkungan, menyambung database, menjalankan server |
| `server/internal/antrean/perkiraan.go` | Hitungan waktu tunggu, tanpa database |
| `server/internal/antrean/skema.sql` | Tabel dan indeks, dijalankan saat server menyala (`if not exists`) |
| `server/internal/antrean/gudang.go` | Semua aturan antrean di PostgreSQL |
| `server/internal/siaran/siaran.go` | Daftar layar tersambung |
| `server/internal/web/` | `rute.go` (API), `langsung.go` (SSE), `batas.go` (batas per IP) |
| `web/src/lib/` | `api.ts`, `langsung.ts`, `simpanan.ts`, `tampil.ts` |
| `web/src/layar/` | `Beranda`, `TukangCukur`, `TV`, `Pelanggan` (`.tsx`) |
| `web/uji/` | Playwright |

---

### Task 1: Server kecil dan uji SSE di Railway

**Files:** Create `server/go.mod`, `server/main.go`, `server/internal/web/rute.go`, `.gitignore`, `README.md`; Test `server/internal/web/rute_test.go`

**Produces:** `web.Baru(p web.Pilihan) http.Handler`, dengan `Pilihan{AsalDiizinkan []string}`

- [ ] **1. Tes gagal:** `TestSehat` (`GET /sehat` → 200, isi `ok`), `TestAsal` (asal yang diizinkan menerima `Access-Control-Allow-Origin`, asal lain tidak).
- [ ] **2.** `cd server; go test ./...` → gagal karena `web.Baru` belum ada.
- [ ] **3. Buat** `web.Baru`, dan `main.go` yang membaca `PORT` (bawaan 8080) dan `ASAL` (dipisah koma). Tambah rute sementara `GET /uji-langsung` yang mengirim jam tiap 25 detik sebagai SSE.
- [ ] **4.** `go test ./...` → lulus. `curl -N localhost:8080/uji-langsung` → baris muncul satu per satu.
- [ ] **5. Commit** di repo lokal baru `Antre`: `server kecil dan uji sambungan langsung`.
- [ ] **6. Perlu Ravelino:** setujui repo GitHub publik `Ravelino-R/Antre`, buat akun Railway, sambungkan repo. Tugas 2 dan 3 bisa jalan sambil menunggu.
- [x] **7. Ukur di Railway:** `curl -N -m 1200` ke `/uji-langsung`. Catat di `rancangan.md` berapa lama sambungan bertahan dan berapa lama server bangun setelah tidur. Kalau baris tertahan dan baru datang sekaligus, berhenti dan bahas ulang pilihan SSE sebelum Tugas 4.

### Task 2: Perkiraan waktu

**Files:** Create `server/internal/antrean/perkiraan.go`; Test `perkiraan_test.go`

**Produces:**
- `RataRata(terakhir []time.Duration) time.Duration`
- `Perkiraan(rata time.Duration, berjalan []*time.Duration, menunggu int) []time.Duration`. `berjalan` berisi satu butir per kursi terbuka: `nil` kalau kosong, selain itu lama layanan yang sudah berjalan. Hasilnya waktu tunggu tiap orang sesuai urutan, belum dibulatkan.

- [ ] **1. Tes gagal** (`m` = menit):

```go
RataRata(nil) == 25*m
RataRata([]time.Duration{10*m, 20*m}) == 15*m
RataRata([]time.Duration{10*time.Second}) == 5*m
RataRata([]time.Duration{300*m}) == 60*m
Perkiraan(20*m, []*time.Duration{nil}, 2)              // 0, 20m
Perkiraan(20*m, []*time.Duration{p(5*m)}, 2)           // 15m, 35m
Perkiraan(20*m, []*time.Duration{p(5*m), p(15*m)}, 3)  // 5m, 15m, 25m
Perkiraan(20*m, []*time.Duration{p(50*m)}, 1)          // 0
```

- [ ] **2.** `go test ./internal/antrean -run 'RataRata|Perkiraan'` → gagal.
- [ ] **3. Buat** keduanya: tiap orang masuk ke kursi yang paling cepat kosong, lalu kursi itu mundur sebesar `rata`.
- [ ] **4.** Perintah yang sama → lulus. **5. Commit:** `hitung perkiraan waktu tunggu`.

### Task 3: Gudang antrean

**Files:** Create `skema.sql`, `gudang.go`; Test `gudang_test.go` (semua di `server/internal/antrean/`)

**Consumes:** `RataRata`, `Perkiraan`

**Produces:**

```go
type Kursi struct { Kursi int `json:"kursi"`; Buka bool `json:"buka"`; Nomor *int `json:"nomor"` }
type Tunggu struct { Nomor int `json:"nomor"`; Giliran time.Time `json:"giliran"` }
type Keadaan struct {
  Kode string `json:"kode"`; Versi int64 `json:"versi"`; Sekarang time.Time `json:"sekarang"`; Berakhir time.Time `json:"berakhir"`
  Kursi []Kursi `json:"kursi"`; Menunggu []Tunggu `json:"menunggu"`; Dilewati []int `json:"dilewati"`
}
func BaruGudang(ctx, *pgxpool.Pool, jam func() time.Time) (*Gudang, error) // menjalankan skema dan menghapus demo lama
func (*Gudang) BuatToko(ctx) (kunci string, k Keadaan, err error)          // juga menghapus demo lama
func (*Gudang) Lihat(ctx, kode string) (Keadaan, error)
func (*Gudang) Ambil(ctx, kode, kunciHP, nama string) (nomor int, k Keadaan, err error)
func (*Gudang) Batal(ctx, kode, kunciHP string, nomor int) (Keadaan, error)
func (*Gudang) Panggil(ctx, kode, kunci string, kursi int) (Keadaan, error)
func (*Gudang) PanggilUlang(ctx, kode, kunci string, kursi, nomor int) (Keadaan, error)
func (*Gudang) Selesai(ctx, kode, kunci string, nomor int) (Keadaan, error)
func (*Gudang) Lewati(ctx, kode, kunci string, nomor int) (Keadaan, error)
func (*Gudang) AturKursi(ctx, kode, kunci string, kursi int, buka bool) (Keadaan, error)
func (*Gudang) Nama(ctx, kode, kunci string) (map[int]string, error)
var ErrTidakAda, ErrBerakhir, ErrKunci, ErrPenuh, ErrKosong, ErrKursi, ErrStatus error
```

**Tabel:**
- `toko(kode pk, kunci_hash, kursi_buka int[], nomor_terakhir, versi, dibuat)`
- `nomor(kode fk on delete cascade, nomor, kunci_hash, nama, status, kursi, dipanggil, selesai)`, kunci utama `(kode, nomor)`, unik `(kode, kunci_hash)`, dan indeks unik `(kode, kursi) where status = 'dipanggil'`

Tes memakai `DATABASE_UJI` kalau ada (CI). Kalau tidak, `embedded-postgres` v1.34.0 menjalankan PostgreSQL 18 tanpa pemasangan. Satu database dipakai bersama oleh seluruh paket, dan tiap tes membuat toko sendiri.

- [ ] **1. Tes gagal:**
  - `TestIsiAwal`: kursi 1 dan 2 buka, kursi 1 melayani 11, menunggu 12, 13, 14.
  - `TestPanggilBersamaan`: 4 kursi terbuka dan kosong dengan 20 nomor menunggu; 4 goroutine memanggil serentak, diulang 5 kali dengan `Selesai` di antaranya → 20 nomor berbeda, semuanya terpanggil.
  - `TestAmbilBerulang`: 10 goroutine dengan kunci HP yang sama → satu nomor. 10 kunci berbeda → 10 nomor berurutan tanpa celah.
  - `TestPanggilDuaKali`: panggilan kedua ke kursi yang sama → `ErrKursi`, daftar tunggu tidak berubah.
  - `TestStatus`: `Selesai` dua kali, `Batal` setelah dipanggil, dan `PanggilUlang` untuk nomor yang tidak dilewati → `ErrStatus`. `Panggil` tanpa antrean → `ErrKosong`.
  - `TestLewati`: nomor pindah ke `Dilewati`, lalu `PanggilUlang` membawanya ke kursi kosong.
  - `TestKursi`: menutup kursi yang melayani, kursi 5, atau kursi terbuka terakhir → `ErrKursi`.
  - `TestKunci`: kunci salah → `ErrKunci` untuk tiap aksi tukang cukur, `Nama`, dan `Batal` nomor orang lain.
  - `TestPenuh`: nomor ke-101 → `ErrPenuh`.
  - `TestBerakhir`: jam maju 24 jam → `ErrBerakhir`; `BuatToko` berikutnya menghapus toko itu, lalu `ErrTidakAda`.
  - `TestNama`: nama 200 emoji menjadi 30 rune; JSON `Keadaan` tidak memuat nama.
  - `TestVersi`: tiap perubahan menaikkan versi tepat 1; `Ambil` berulang tidak menaikkannya.
- [ ] **2.** `go test ./internal/antrean` → gagal.
- [ ] **3. Buat** skema dan gudang. Semua perubahan lewat satu fungsi `ubah(ctx, kode, func(tx) error)` yang menjalankan `select … for update` pada baris `toko`, memeriksa umur, menaikkan versi, dan membaca `Keadaan` sebelum commit. Kunci dibuat dari 32 byte `crypto/rand`; kode toko 8 huruf kecil atau angka.
- [ ] **4.** `go test ./internal/antrean` → lulus. Di CI ditambah `-race`.
- [ ] **5. Commit:** `aturan antrean di PostgreSQL`.

### Task 4: API dan siaran

**Files:** Create `siaran/siaran.go`, `web/langsung.go`, `web/batas.go`; Modify `web/rute.go`, `main.go`; Test di sebelahnya

**Consumes:** semua milik `Gudang`

**Produces:** `siaran.Baru(batas int)`, `Ikut(kode string) (<-chan antrean.Keadaan, func(), error)`, `Kirim(antrean.Keadaan)`. `Pilihan` bertambah `Gudang` dan `Siaran`.

| Rute | Isi | Hasil |
|---|---|---|
| `POST /api/toko` | | 201 `{kunci, keadaan}` |
| `GET /api/toko/{kode}` | | `Keadaan` |
| `GET /api/toko/{kode}/langsung` | | SSE, tiap `data:` berisi `Keadaan` |
| `GET /api/toko/{kode}/nama` | Bearer kunci toko | `{"12":"Budi"}` |
| `POST /api/toko/{kode}/nomor` | Bearer kunci HP, `{nama}` | `{nomor, keadaan}` |
| `POST /api/toko/{kode}/nomor/{n}/batal` | Bearer kunci HP | `Keadaan` |
| `POST /api/toko/{kode}/nomor/{n}/selesai`, `…/lewati` | Bearer kunci toko | `Keadaan` |
| `POST /api/toko/{kode}/kursi/{k}/panggil` | Bearer kunci toko, `{nomor?}` untuk panggil ulang | `Keadaan` |
| `PUT /api/toko/{kode}/kursi/{k}` | Bearer kunci toko, `{buka}` | `Keadaan` |

Galat berbentuk `{kode, pesan}`: `ErrTidakAda` 404, `ErrBerakhir` 410, `ErrKunci` 401, `ErrPenuh`, `ErrKosong`, `ErrKursi`, dan `ErrStatus` 409, batas IP atau layar 429, isi salah 400. Galat lain 500 tanpa rincian; rinciannya hanya di log.

- [ ] **1. Tes gagal:**
  - `TestSiaranTerbaru`: penerima lambat hanya mendapat keadaan terakhir, dan `Kirim` tidak pernah tertahan.
  - `TestSiaranBatas`: layar ke-21 ditolak; setelah satu keluar, bisa masuk lagi.
  - `TestAlur`: buat toko → sambung SSE → `panggil` → SSE menerima versi baru dengan nomor 12 di kursi 2.
  - `TestTanpaCelah`: perubahan tepat saat layar menyambung tetap sampai ke layar itu.
  - `TestLangsungBerakhir`: toko kedaluwarsa → 410, bukan SSE. Sambungan yang sudah terbuka ditutup pada waktu `Berakhir`.
  - `TestGalat`: satu kasus per baris daftar galat, dan isi 500 tidak memuat teks galat PostgreSQL.
  - `TestBatasIP`: permintaan toko ke-11 dalam satu jam → 429; satu jam kemudian diterima.
- [ ] **2.** `go test ./internal/siaran ./internal/web` → gagal.
- [ ] **3. Buat.** Saluran penerima berukuran 1 dengan isi lama diganti. Layar didaftarkan ke siaran sebelum `Lihat` dipanggil. SSE mengirim `: ` tiap 25 detik. Isi permintaan dibatasi 4 KB. Hapus `/uji-langsung`. Periksa di dokumentasi Railway header mana yang memuat IP pengunjung dan bagian mana yang tidak bisa dipalsukan, lalu catat di komentar `batas.go`.
- [ ] **4.** `go test ./...` dan `go vet ./...` → lulus. **5. Commit:** `API dan pembaruan langsung`.

### Task 5: Logika browser

**Files:** Create `web/` (Vite React TS), `web/src/lib/*.ts`; Test `web/src/lib/*.test.ts`

**Consumes:** rute dan bentuk JSON Tugas 4

**Produces:**

```ts
type StatusNomor = { jenis: 'menunggu'; didepan: number; menit: number } | { jenis: 'dipanggil'; kursi: number } | { jenis: 'dilewati' | 'selesai' }
statusNomor(k: Keadaan, nomor: number): StatusNomor
teksTunggu(menit: number): string
label(nomor: number): string
sambung(kode: string, terima: (k: Keadaan) => void, kabar: (s: 'tersambung' | 'menyambung' | 'berakhir') => void): () => void
bangunkan(batasMs?: number): Promise<boolean>   // bawaan 120_000
simpanan: { ambil(kunci: string): string | null; simpan(kunci: string, nilai: string): void }
class GalatApi extends Error { kode: string; status: number }
```

- [ ] **1. Tes gagal:**
  - `label(14) === 'A-014'`
  - `teksTunggu`: 0 dan 2 → `sebentar lagi`; 3 → `kira-kira 5 menit`; 23 → `kira-kira 25 menit`
  - `statusNomor` untuk keempat jenis; `menit` dihitung dari `giliran - sekarang`, bukan dari jam HP.
  - `sambung` mengabaikan versi yang lebih lama; memutus sambungan saat halaman tidak terlihat, lalu mengambil `GET` terbaru dan menyambung ulang saat terlihat lagi; pada 410 memanggil `berakhir` dan berhenti.
  - `bangunkan` mencoba lagi sampai berhasil dan mengembalikan `false` setelah batasnya.
  - `simpanan` memakai memori kalau `localStorage` melempar galat.
- [ ] **2.** `npx.cmd vitest run` di `web` → gagal. **3. Buat.** `EventSource` tidak memberi tahu status HTTP, jadi setelah galat `sambung` memeriksa `GET /api/toko/{kode}`. Alamat server dari `VITE_API`; build berhenti kalau kosong.
- [ ] **4.** Perintah yang sama dan `npx.cmd tsc --noEmit` → lulus. **5. Commit:** `logika sambungan dan status nomor`.

### Task 6: Tampilan

**Files:** Create `web/src/layar/*.tsx`, `web/src/App.tsx`, `web/src/gaya.css`; Modify `docs/rancangan.md` (bagian Tampilan)

**Consumes:** semua milik Tugas 5

- [ ] **1. Tunjukkan arah tampilan** untuk layar pelanggan, tukang cukur, dan TV. **Berhenti sampai Ravelino memilih**, lalu catat pilihannya di `rancangan.md`.
- [ ] **2. Buat rute:** `#/` Beranda, `#/a/KODE` Pelanggan, `#/t/KODE` TukangCukur, `#/tv/KODE` TV. Rute lain menampilkan "Halaman tidak ditemukan" dengan tautan ke beranda.
- [ ] **3. Beranda:** `bangunkan()` langsung berjalan. Selama menunggu tampil antrean contoh bergerak bertanda "Contoh" dan teks "Menyiapkan demo, biasanya beberapa detik". Kalau gagal: "Demo sedang istirahat", gambar tampilan, dan tombol "Coba lagi".
- [ ] **4. Pelanggan:** formulir nama ("Pakai nama rekaan, ini demo"), lalu status (saat dipanggil: "Giliran Anda, Kursi 2"), "Batalkan", dan catatan "Buka lagi halaman ini untuk melihat posisi terbaru". Kunci HP dibuat dan disimpan sebelum permintaan pertama. Setelah selesai atau batal, tombol "Ambil nomor lagi" membuat kunci baru.
- [ ] **5. Tukang cukur:** tombol per kursi, daftar tunggu dengan nama, daftar dilewati, buka atau tutup kursi, tautan, dan QR. Tanpa kunci tersimpan: "Layar ini hanya bisa dipakai di browser yang membuat demonya" dan tautan "Coba demo".
- [ ] **6. TV:** nomor besar per kursi, dan QR ke `#/a/KODE`. Panggilan baru diumumkan lewat `aria-live`.
- [ ] **7. Periksa** di browser pada lebar 375 dan 1280, dengan papan ketik, dan dengan gerakan dikurangi. Nama `<img onerror=alert(1)>` tampil sebagai teks. Tidak ada galat di konsol.
- [ ] **8. Commit:** `layar pelanggan, tukang cukur, dan TV`.

### Task 7: Uji alur dan penerbitan

**Files:** Create `web/playwright.config.ts`, `web/uji/alur.spec.ts`, `.github/workflows/terbitkan.yml`; Modify `README.md`

- [ ] **1. Tulis tes Playwright** dengan dua konteks browser terhadap server dan database lokal:
  - Tukang cukur menekan "Panggil", lalu HP berubah menjadi "Giliran Anda, Kursi 2" tanpa dimuat ulang.
  - HP offline, tukang cukur memanggil, HP online lagi → status terbaru tampil.
  - Ketuk "Ambil nomor" dua kali → satu nomor.
  - Layar tukang cukur tanpa kunci → penjelasan, tanpa tombol "Panggil".
- [ ] **2.** `npx.cmd playwright test` → lulus. Pastikan tesnya benar-benar memeriksa: matikan `Siaran.Kirim` sementara, lihat tes pertama gagal, lalu kembalikan.
- [ ] **3. Workflow** mengikuti `Lapang/.github/workflows/terbitkan.yml`. Tiga pekerjaan berjalan bersamaan: tes Go dengan `-race` dan layanan `postgres:18`, tes web, dan Playwright. Penerbitan menunggu ketiganya. Di Railway, nyalakan "Wait for CI" dan ganti cabangnya ke `main`.
- [ ] **4. README:** tujuan, gambar, cara menjalankan, cara mencegah nomor ganda, dan batasan demo.
- [ ] **5. Perlu Ravelino:** buat proyek Neon (Singapura, PostgreSQL 18), isi `DATABASE_URL` di Railway serta variabel `VITE_API` di GitHub, lalu setujui penerbitan.
- [ ] **6. Uji versi online:** alur dua perangkat dengan QR, dan membuka situs saat server tidur.
- [ ] **7. Commit:** `uji alur dan penerbitan`.

### Task 8: Bangunan di portofolio

**Files:** Modify `WebPortofolio/src/data.js`, `WebPortofolio/src/bangunan.js`; Create `WebPortofolio/public/proyek/antre/*.jpg`

- [ ] **1.** Di cabang baru, tambah blok `id: 'antre'` dengan `teknologi: ['Go', 'React', 'TypeScript', 'PostgreSQL']`, tautan demo dan kode, serta catatan bahwa barbershop dan antreannya contoh.
- [ ] **2.** Buat `barbershop()` di `bangunan.js` dengan tiang bergaris yang berputar (diam untuk `prefers-reduced-motion`), dan daftarkan di `pembuat`.
- [ ] **3.** `npm.cmd test` dan `npm.cmd run build` → lulus. Periksa siang, malam, dan ukuran HP di browser.
- [ ] **4. Commit**, lalu minta persetujuan Ravelino sebelum menerbitkan.

### Task 9: Tampilan baru di layar pelanggan, tukang cukur, dan TV

Mengganti arah "Karcis kertas" (lihat bagian Tampilan di rancangan). Contoh yang disetujui: `.superpowers/arah/modern-src.html`; warna, ukuran, dan gerak mengikuti contoh itu, kodenya tidak disalin mentah. Task 9 dan 10 dikerjakan sebelum situs terbit dan sebelum Task 8.

**Files:** ubah `web/src/gaya.css`, `web/src/main.tsx` (huruf), `web/src/layar/{Pelanggan,TukangCukur,TV,PapanTV,bagian}.tsx`, `web/package.json`; buat `web/src/layar/Nomor.tsx`, `web/src/lib/tarik.ts`, `web/src/lib/bunyi.ts` beserta tesnya.

**Interfaces (dipakai Task 10):**
- `Nomor({ nomor }: { nomor: number | null })`: digit bergulir; teks "A-015" atau "Kosong" selalu ada untuk pembaca layar dan tes.
- `Karcis({ sibuk, onAmbil }: { sibuk: boolean; onAmbil: () => void })`: tombol bernama "Ambil nomor", ditarik atau ditekan.
- `Jalur({ depan, saya }: { depan: number[]; saya: number })`: nomor di depan lalu "Anda", bergeser maju.
- `lepas(jarak: number): boolean` di `tarik.ts`: `true` mulai 56 px.
- `buatBunyi(): { nyala: boolean; alih(): void; panggil(): void }` di `bunyi.ts`.

- [ ] **Step 1:** Tes gagal dulu: `lepas(55) === false`, `lepas(56) === true`; `panggil()` tidak membuat AudioContext selama bunyi mati; Nomor memuat teks "A-015" dan "Kosong".
- [ ] **Step 2:** Token dan gaya baru; hapus Newsreader dan League Gothic beserta gaya yang tidak lagi dipakai. Kuning hanya pada panggilan.
- [ ] **Step 3:** Pelanggan: nama (boleh kosong) di atas karcis. Karcis lepas saat ditarik atau ditekan, menunggu jawaban server, dan kembali ke tempatnya dengan pesan kalau gagal. Setelah itu nomor, posisi, jalur, dan "Batalkan". Dipanggil: layar penuh kuning, dan getar hanya saat status berubah menjadi dipanggil, bukan saat halaman dibuka.
- [ ] **Step 4:** Tukang cukur: satu baris per kursi, daftar tunggu dan yang dilewati, dan semua tindakan lama tetap ada. Nomor bergerak ke kursi hanya setelah server menjawab.
- [ ] **Step 5:** TV: kartu kursi, tombol bunyi (mati sejak awal, bunyi hanya untuk panggilan baru), QR tetap terbaca dari jauh. Kuning mengikuti aturan lama: panggilan yang tiba di TV itu.
- [ ] **Step 6:** Semua aturan ketuk ganda, sambung ulang, dan pesan galat tetap berlaku. Vitest, build, dan Playwright lulus.
- [ ] **Step 7:** Commit `tampilan baru yang lebih sederhana dan interaktif`.

### Task 10: Beranda yang bisa dimainkan

**Files:** ubah `web/src/layar/Beranda.tsx`, `web/uji/alur.spec.ts`, `README.md`, `docs/gambar/`; buat `web/src/lib/simulasi.ts`, `web/src/layar/Panggung.tsx` beserta tesnya; hapus `lib/demo.ts` bagian contoh kalau tidak lagi dipakai.

**Interfaces:** memakai komponen Task 9. `simulasi.ts`: `mulai(): Simulasi`, `ambil(s)`, `panggil(s, kursi)`, `selesai(s, kursi)`, `panduan(s): string`, semuanya fungsi murni yang mengembalikan keadaan baru.

- [ ] **Step 1:** Tes gagal dulu: mulai = kursi 1 berisi 11, kursi 2 kosong, menunggu 12, 13, 14; `ambil` memberi 15 dan hanya sekali; `panggil` mengambil nomor terkecil dan menolak kursi terisi atau antrean kosong; `panduan` sesuai tiap keadaan.
- [ ] **Step 2:** Panggung tiga layar seperti contoh; di HP tersusun TV, HP, tukang cukur. Diberi keterangan bahwa ini simulasi. Tidak pernah memanggil server.
- [ ] **Step 3:** "Coba demo" dan semua keadaan server (menyiapkan, membuka, istirahat, galat) tetap jalan. "Cara mencoba" diringkas.
- [ ] **Step 4:** Tes Playwright: menarik karcis dengan mouse, lalu memanggil sampai "Giliran Anda", tanpa permintaan ke `/api/`.
- [ ] **Step 5:** README dan gambar memakai tampilan baru. Vitest, build, dan Playwright lulus. Commit `beranda yang bisa dimainkan`.
