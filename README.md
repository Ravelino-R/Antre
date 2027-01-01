# Antre

Demo antrean online untuk barbershop. Pelanggan mengambil nomor dari HP, pergi dulu, lalu kembali saat gilirannya dekat. Saat tukang cukur memanggil, HP pelanggan dan TV di ruang tunggu berubah tanpa dimuat ulang.

Server ditulis dengan Go (`net/http` dan `pgx`), tampilan dengan React dan TypeScript, datanya di PostgreSQL.

**Coba:** <https://ravelino-r.github.io/Antre/>

![Beranda: HP, TV, dan tukang cukur dalam satu halaman, saat A-015 dipanggil](docs/gambar/beranda.jpg)

Beranda bisa langsung dimainkan dengan satu perangkat: tarik karcis di HP, lalu panggil nomornya sebagai tukang cukur. Bagian ini simulasi di browser dan tidak memanggil server. Tombol "Coba demo" membuat demo sungguhan, dengan layar terpisah yang tersambung lewat server.

![Layar TV: kursi 1 baru memanggil A-015](docs/gambar/tv.jpg)

| Layar tukang cukur | HP pelanggan |
|---|---|
| ![Dua kursi, daftar tunggu, dan kode QR](docs/gambar/tukang.jpg) | ![Layar kuning: Giliran Anda, Kursi 1](docs/gambar/hp.jpg) |

Gambar diambil dari aplikasi yang dijalankan di komputer lokal.

## Mencoba demo sungguhan

1. Tekan "Coba demo". Layar tukang cukur terbuka, sudah berisi beberapa nomor contoh.
2. Buka layar TV di tab kedua, lalu pindai kode QR pelanggan dengan HP dan ambil nomor.
3. Di layar tukang cukur, tekan "Selesai" dan "Panggil" sampai nomor Anda dipanggil.

Server gratisnya tidur saat sepi, jadi permintaan pertama bisa lebih lambat. Sekali diukur (2026-12-26): sekitar 2,9 detik setelah 11,5 menit sepi, yaitu server ditambah permintaan database pertama.

## Mencegah nomor ganda

Semua aturan ada di [`server/internal/antrean/gudang.go`](server/internal/antrean/gudang.go).

- Setiap perubahan pada satu barbershop lebih dulu mengunci barisnya (`select ... for update`), jadi dua perubahan berjalan bergantian.
- Database menjadi pengaman kedua ([`skema.sql`](server/internal/antrean/skema.sql)): satu nomor hanya ada sekali per barbershop, satu kunci HP hanya punya satu nomor, dan indeks unik membuat satu kursi hanya melayani satu nomor.
- HP membuat kunci acak sebelum mengambil nomor. Permintaan yang diulang dengan kunci sama mendapat nomor yang sama.

Buktinya ada di `gudang_test.go`, memakai PostgreSQL sungguhan. `TestPanggilBersamaan` membuat empat kursi memanggil serentak, lima putaran, dan memeriksa bahwa 20 nomor yang terpanggil semuanya berbeda. Kalau penguncian baris dihapus, tes ini gagal dengan "nomor 13 dipanggil dua kali". `TestAmbilBerulang` mengirim sepuluh permintaan serentak dengan kunci yang sama dan mendapat satu nomor.

## Pembaruan langsung

- Tiap layar membuka satu aliran Server-Sent Events. Server mengirim keadaan antrean lengkap beserta nomor versinya, lalu mengirim lagi setelah setiap perubahan tersimpan. Layar mengabaikan versi yang lebih lama.
- Kalau sambungan putus, layar menampilkan "Menyambung ulang", mengambil keadaan terbaru, lalu membuka aliran lagi dengan jeda yang makin panjang, paling lama 30 detik.
- Halaman yang tidak terlihat menutup sambungannya, supaya server bisa tidur, dan mengambil keadaan terbaru saat dibuka lagi.
- Daftar layar tersambung disimpan di memori, jadi rancangan ini untuk satu server. Database tetap sumber kebenaran.

## Menjalankan di komputer

Perlu Go (versi di `server/go.mod` diunduh otomatis) dan Node 26. PostgreSQL tidak perlu dipasang: PostgreSQL sementara diunduh lewat npm, lalu dihapus datanya saat berhenti.

```sh
cd web
npm ci
npm run lokal
```

Buka <http://localhost:5173/Antre/>. Tekan Ctrl+C untuk berhenti.

## Tes

```sh
cd server
go test ./...          # aturan antrean, API, siaran

cd ../web
npm test               # logika tampilan (Vitest)
npx playwright test    # alur dengan dua layar; di komputer memakai Chrome terpasang
```

`npx playwright test` menyalakan PostgreSQL sementara, server Go, dan tampilan hasil build, lalu mematikan semuanya. Yang diperiksa: HP berubah saat dipanggil, HP yang sempat offline, ketuk ganda, layar tukang cukur tanpa kunci, muat ulang, pengumuman di TV, server yang mati lalu hidup lagi, cara menarik karcis, bunyi TV, gerak minimal, dan simulasi beranda yang tidak memanggil `/api/`.

Kalau `DATABASE_UJI` diisi alamat PostgreSQL, kedua jenis tes memakai server itu. Pakai database kosong yang boleh diisi data uji.

GitHub Actions ([`terbitkan.yml`](.github/workflows/terbitkan.yml)) menjalankan tes Go (dengan `-race`), tes web, dan Playwright. Situs hanya terbit dari `main` setelah ketiganya lulus.

| Variabel | Dipakai | Isi |
|---|---|---|
| `DATABASE_URL` | server | Alamat PostgreSQL. Tanpa ini `/api/` menjawab 503. |
| `PORT` | server | Port, bawaan `8080` |
| `ASAL` | server | Asal browser yang diizinkan, dipisah koma |
| `VITE_API` | build tampilan | Alamat server |

## Batasan demo

- Server di paket gratis yang tidur saat sepi, dan berhenti kalau jatah bulanannya habis.
- Demo ditolak setelah 24 jam. Datanya dihapus saat database pertama dipakai setelah server menyala, atau saat ada demo baru.
- Tidak ada akun. Layar tukang cukur hanya bisa dipakai di browser yang membuat demonya.
- 1 sampai 4 kursi, paling banyak 100 nomor dan 20 layar tersambung per demo, dan 10 demo baru per jam per alamat IP.
- Tidak ada notifikasi. Pelanggan harus membuka halamannya untuk melihat posisi.
- TV yang sambungannya mati tanpa pemberitahuan dari browser belum terdeteksi.
- Nama panggilan hanya terlihat oleh tukang cukur. Pakai nama rekaan.
