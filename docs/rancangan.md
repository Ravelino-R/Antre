# Rancangan Antre (disetujui 2026-12-26)

**Tujuan:** demo antrean online untuk barbershop. Pelanggan mengambil nomor dari HP, pergi dulu, lalu kembali saat gilirannya dekat. Proyek ini membuktikan Go dan React yang ada di CV tetapi belum ada di portofolio.

**Untuk siapa:** perekrut dan calon klien yang mencoba demo, sebagai pelanggan dan sebagai tukang cukur.

**Keputusan Ravelino:** membuat Antre dengan Go dan React, server di Render gratis, database di Neon.

Butir bertanda **(usulan)** adalah pilihan saya yang belum dibahas di percakapan. Semuanya masih bisa diganti.

## Pendekatan

| Pilihan server | Pertimbangan |
|---|---|
| **Render gratis (dipilih)** | Tanpa biaya. Tidur setelah 15 menit sepi dan butuh sekitar 1 menit untuk bangun. |
| Google Cloud Run | Bayar sesuai pemakaian dan berhenti saat sepi. Pengaturannya lebih rumit. |
| Render berbayar | Selalu menyala, mulai $7 per bulan. Bisa dipilih nanti tanpa mengubah kode. |

| Pilihan pembaruan langsung | Pertimbangan |
|---|---|
| **Server-Sent Events (dipilih)** | Kabar hanya mengalir dari server ke layar. Browser menyambung ulang sendiri. |
| WebSocket | Dua arah, tetapi arah kedua tidak dibutuhkan. Sambung ulang harus dibuat sendiri. |
| Bertanya ke server tiap beberapa detik | Paling sederhana, tetapi lebih lambat terasa dan lebih boros. |

## Layar

```
 HP pelanggan             Layar tukang cukur
 Nomor Anda  A-014        Kursi 1: A-011  [Selesai] [Lewati]
 2 orang lagi             Kursi 2: kosong [Panggil]
 kira-kira 25 menit       Menunggu: 012, 013, 014
 [Batalkan]               Dilewati: 009   [Panggil ulang]
```

1. **Beranda:** penjelasan singkat dan tombol "Coba demo", yang membuat barbershop contoh dan membuka layar tukang cukur.
2. **Tukang cukur:** kursi, daftar tunggu, daftar yang dilewati, serta tautan dan QR untuk dibuka di perangkat lain.
3. **TV:** nomor yang sedang dipanggil di tiap kursi, dan QR untuk mengambil nomor.
4. **Pelanggan:** ambil nomor, lalu lihat posisi dan perkiraan waktu.

**(usulan)** Barbershop contoh dimulai dengan 2 kursi, 1 nomor berstatus dipanggil (sedang di kursi), dan 3 nomor menunggu, supaya layar tidak kosong. Kursi bisa dibuka atau ditutup, 1 sampai 4 kursi. Kursi yang sedang melayani tidak bisa ditutup.

**(usulan)** Pelanggan boleh mengisi nama panggilan. Hanya tukang cukur yang melihatnya, dan formulirnya meminta nama rekaan.

## Status nomor

```
 menunggu --Panggil--> dipanggil --Selesai--> selesai
    |                      |
 Batalkan               Lewati
    v                      v
  batal                dilewati --Panggil ulang--> dipanggil
```

- "Panggil" mengambil nomor terkecil yang menunggu untuk kursi yang kosong.
- "Panggil ulang" membawa nomor yang dilewati ke kursi yang kosong.
- Pelanggan hanya bisa membatalkan saat statusnya masih menunggu.
- Perpindahan lain ditolak server dengan pesan yang jelas.

## Aturan

- **Tidak ada nomor ganda.** Setiap perubahan mengunci baris barbershop di PostgreSQL lebih dulu, jadi dua kursi yang menekan "Panggil" bersamaan mendapat nomor berbeda. Indeks unik menjadi pengaman kedua: satu nomor hanya ada sekali per barbershop, dan satu kursi hanya melayani satu nomor.
- **Aman ditekan dua kali.** HP membuat kunci acak sebelum mengambil nomor. Permintaan ulang dengan kunci yang sama mengembalikan nomor yang sama. "Panggil" ditolak kalau kursinya sudah terisi. "Selesai", "Lewati", dan "Panggil ulang" menyebut nomor yang dimaksud, jadi ketukan kedua tidak mengenai nomor berikutnya.
- **Perkiraan waktu (usulan).** Lama layanan adalah rata-rata 5 layanan terakhir, dibatasi 5 sampai 60 menit, dan 25 menit kalau belum ada data. Server memperkirakan kapan tiap kursi kosong, lalu membagikan orang di depan ke kursi yang paling cepat kosong. Layar membulatkan hasilnya ke 5 menit dan menghitung mundur sendiri.
- **Privasi.** Layar umum dan pembaruan langsung hanya memuat nomor, tanpa nama. Nama diambil terpisah dengan kunci tukang cukur.
- **Akses.** Tidak ada akun. "Coba demo" memberi browser itu kunci acak untuk layar tukang cukur. Kunci dikirim lewat header, tidak pernah lewat alamat, dan server hanya menyimpan hash-nya. Pembatalan nomor memakai kunci milik HP pelanggan.
- **Umur demo.** Barbershop contoh ditolak setelah 24 jam. Datanya dihapus saat server menyala dan saat demo baru dibuat, jadi tidak perlu jadwal yang terus membangunkan database.
- **Batas (usulan).** 100 nomor per barbershop, 10 demo baru per jam per alamat IP, 20 layar tersambung per barbershop.

## Pembaruan langsung

1. Saat layar tersambung, server mengirim keadaan antrean yang lengkap beserta nomor versinya.
2. Setelah setiap perubahan tersimpan di database, server mengirim keadaan lengkap yang baru. Layar mengabaikan versi yang lebih lama.
3. Kalau internet putus, layar menampilkan "Menyambung ulang", lalu mengambil keadaan terbaru saat tersambung.
4. Server mengirim baris kosong tiap 25 detik supaya sambungan tidak dianggap mati. **(usulan)**

Daftar layar yang tersambung disimpan di memori server. Itu cukup karena Render gratis hanya menjalankan satu server. Database tetap menjadi sumber kebenaran, jadi server boleh dimulai ulang kapan saja.

**Batasan:** versi pertama tidak mengirim notifikasi. Kalau browser HP ditutup atau layarnya mati, pelanggan melihat posisi terbaru saat membuka halamannya lagi.

## Saat server tidur

- Halaman ada di GitHub Pages, jadi langsung terbuka dan segera membangunkan server.
- Selama menunggu, beranda menampilkan contoh antrean yang bergerak, dengan tulisan "Contoh" dan "Menyiapkan demo, sekitar 1 menit".
- Kalau server belum menjawab setelah 2 menit, tampil "Demo sedang istirahat", gambar tampilan, dan tombol coba lagi. **(usulan)**
- Render menghitung lalu lintas masuk, dan kiriman dari server tidak disebut ikut dihitung. Karena itu, layar yang sedang terlihat memanggil `/sehat` tiap 5 menit. Panggilan ini tidak menyentuh database.

## Susunan teknis

| Bagian | Pilihan |
|---|---|
| Tampilan | React, TypeScript, Vite, di GitHub Pages |
| Server | Satu program Go: pustaka standar `net/http`, dan `pgx` untuk PostgreSQL |
| Database | PostgreSQL di Neon |
| Lokasi | Singapura untuk Render dan Neon |
| Repo | Satu repo `Antre`, dengan folder `server` dan `web` |

- Alamat halaman memakai `#`, misalnya `/Antre/#/a/KODE`, supaya tautan dari QR tidak menghasilkan 404 di GitHub Pages.
- Server hanya menerima permintaan browser dari alamat GitHub Pages dan alamat pengembangan lokal.
- Alamat database disimpan sebagai rahasia di Render, tidak pernah di repo.
- Go 1.23.5 di komputer diperbarui ke versi yang masih didukung sebelum mulai.

**Yang perlu dilakukan Ravelino:** membuat akun Render dan Neon, lalu mengisi alamat database di Render.

## Pengujian

- **Aturan antrean:** tes Go dengan PostgreSQL sungguhan, termasuk banyak kursi yang memanggil bersamaan dan pengambilan nomor berulang dengan kunci yang sama.
- **Perkiraan waktu:** tes Go tanpa database.
- **Alur utama:** Playwright dengan dua layar. Tukang cukur memanggil, lalu layar pelanggan berubah tanpa dimuat ulang.
- Semua tes berjalan di GitHub Actions sebelum situs terbit.

## Bukan bagian versi pertama

Pembayaran, WhatsApp atau notifikasi otomatis, memilih tukang cukur tertentu, banyak cabang, akun, dan dua bahasa.

**Yang harus dihindari:** demo yang terlihat rusak saat server tidur, dan jaminan antrean yang hanya diperiksa oleh tampilan.

## Diserahkan ke pembuat

Nama tabel, bentuk API, susunan komponen, dan pustaka QR. Arah warna dan bentuk tampilan ditunjukkan ke Ravelino sebelum layar dibuat.

## Batas layanan (dicek 2026-12-26)

- **Render gratis:** tidur setelah 15 menit tanpa lalu lintas masuk, 750 jam per bulan, satu server, dan bisa dimulai ulang kapan saja. Sumber: [paket gratis](https://render.com/docs/free).
- **Neon gratis:** 100 CU-jam per bulan (sekitar 400 jam pada ukuran terkecil), 1 GB per proyek, dan tidur setelah 5 menit sepi. Sumber: [paket](https://neon.com/docs/introduction/plans).
- **Singapura:** tersedia di [Render](https://render.com/docs/regions) dan [Neon](https://neon.com/docs/introduction/regions).
- **Belum pasti:** halaman yang dibaca tidak menyebut batas lama sambungan SSE di Render, atau apakah pendaftaran meminta kartu. Karena itu, langkah pertama pembuatan adalah server kecil di Render yang menguji SSE.

## Selesai kalau

- Memindai QR dengan HP memberi nomor, dan menekan "Panggil" di layar lain mengubah HP itu tanpa dimuat ulang.
- Tes panggilan bersamaan tidak pernah menghasilkan nomor yang sama di dua kursi.
- Demo bisa dicoba online, juga saat servernya baru bangun.
- Bangunan barbershop berdiri di pulau portofolio, dengan tautan demo dan kode.
