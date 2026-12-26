# Antre

Demo antrean online untuk barbershop: nomor diambil dari HP, dan layarnya berubah langsung saat tukang cukur memanggil. Server Go di Railway, tampilan React di GitHub Pages.

Status: **sedang dibangun**. Baru ada server kecil untuk menguji sambungan langsung (SSE).

## Menjalankan server

Perlu Go (versi di `server/go.mod` diunduh otomatis).

```sh
cd server
go run .
```

Lalu buka sambungan uji dengan `curl -N http://localhost:8080/uji-langsung`.

| Variabel | Isi |
|---|---|
| `PORT` | Port server, bawaan `8080` |
| `ASAL` | Asal browser yang diizinkan, dipisah koma |

## Tes

```sh
cd server
go test ./...
```
