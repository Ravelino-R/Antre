package antrean

import "time"

// Batas dan nilai awal perkiraan waktu layanan.
const (
	rataMinimum  = 5 * time.Minute
	rataMaksimum = 60 * time.Minute
	rataAwal     = 25 * time.Minute
)

// RataRata menghitung rata-rata lama layanan dari data yang diberikan,
// lalu membatasinya ke 5 sampai 60 menit. Kalau belum ada data, hasilnya 25 menit.
// Pemanggil bertanggung jawab memberikan paling banyak 5 layanan terakhir.
func RataRata(terakhir []time.Duration) time.Duration {
	if len(terakhir) == 0 {
		return rataAwal
	}
	var total time.Duration
	for _, d := range terakhir {
		total += d
	}
	rata := total / time.Duration(len(terakhir))
	if rata < rataMinimum {
		return rataMinimum
	}
	if rata > rataMaksimum {
		return rataMaksimum
	}
	return rata
}

// Perkiraan menghitung waktu tunggu tiap orang yang menunggu, sesuai urutan.
// berjalan berisi satu butir per kursi terbuka: nil berarti kursi kosong, selain
// itu lama layanan yang sudah berjalan. Setiap orang masuk ke kursi yang paling
// cepat kosong, lalu kursi itu mundur sebesar rata. Masukan tidak diubah.
func Perkiraan(rata time.Duration, berjalan []*time.Duration, menunggu int) []time.Duration {
	hasil := make([]time.Duration, menunggu)
	if len(berjalan) == 0 {
		return hasil
	}

	sisa := make([]time.Duration, len(berjalan))
	for i, lama := range berjalan {
		if lama == nil {
			continue
		}
		if s := rata - *lama; s > 0 {
			sisa[i] = s
		}
	}

	for i := range hasil {
		kursi := 0
		for j := range sisa {
			if sisa[j] < sisa[kursi] {
				kursi = j
			}
		}
		hasil[i] = sisa[kursi]
		sisa[kursi] += rata
	}
	return hasil
}
