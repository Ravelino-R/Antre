package antrean

import (
	"reflect"
	"testing"
	"time"
)

const m = time.Minute

func p(d time.Duration) *time.Duration {
	return &d
}

func TestRataRata(t *testing.T) {
	kasus := []struct {
		nama     string
		terakhir []time.Duration
		want     time.Duration
	}{
		{"kosong memakai 25 menit", nil, 25 * m},
		{"rata-rata dua layanan", []time.Duration{10 * m, 20 * m}, 15 * m},
		{"di bawah 5 menit dibatasi ke 5 menit", []time.Duration{10 * time.Second}, 5 * m},
		{"di atas 60 menit dibatasi ke 60 menit", []time.Duration{300 * m}, 60 * m},
		{"hanya memakai data yang diberikan", []time.Duration{6 * m, 12 * m, 18 * m}, 12 * m},
	}
	for _, k := range kasus {
		t.Run(k.nama, func(t *testing.T) {
			if got := RataRata(k.terakhir); got != k.want {
				t.Errorf("RataRata(%v) = %v, want %v", k.terakhir, got, k.want)
			}
		})
	}
}

func TestPerkiraan(t *testing.T) {
	kasus := []struct {
		nama     string
		rata     time.Duration
		berjalan []*time.Duration
		menunggu int
		want     []time.Duration
	}{
		{"kursi kosong langsung dipakai", 20 * m, []*time.Duration{nil}, 2, []time.Duration{0, 20 * m}},
		{"kursi sibuk tersisa rata dikurangi berjalan", 20 * m, []*time.Duration{p(5 * m)}, 2, []time.Duration{15 * m, 35 * m}},
		{"dua kursi, tiga orang", 20 * m, []*time.Duration{p(5 * m), p(15 * m)}, 3, []time.Duration{5 * m, 15 * m, 25 * m}},
		{"sisa tidak pernah negatif", 20 * m, []*time.Duration{p(50 * m)}, 1, []time.Duration{0}},
		{"menunggu nol menghasilkan kosong", 20 * m, []*time.Duration{nil}, 0, []time.Duration{}},
		{"tanpa kursi terbuka menghasilkan nol", 20 * m, nil, 2, []time.Duration{0, 0}},
	}
	for _, k := range kasus {
		t.Run(k.nama, func(t *testing.T) {
			if got := Perkiraan(k.rata, k.berjalan, k.menunggu); !reflect.DeepEqual(got, k.want) {
				t.Errorf("Perkiraan(%v, ..., %d) = %v, want %v", k.rata, k.menunggu, got, k.want)
			}
		})
	}
}

func TestPerkiraanTidakMengubahMasukan(t *testing.T) {
	berjalan := []*time.Duration{p(5 * m), nil}
	Perkiraan(20*m, berjalan, 2)
	if *berjalan[0] != 5*m || berjalan[1] != nil {
		t.Errorf("masukan berubah: %v, %v", *berjalan[0], berjalan[1])
	}
}
