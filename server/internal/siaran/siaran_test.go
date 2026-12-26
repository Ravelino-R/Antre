package siaran

import (
	"errors"
	"testing"
	"time"

	"github.com/Ravelino-R/Antre/server/internal/antrean"
)

func keadaan(versi int64) antrean.Keadaan {
	return antrean.Keadaan{Kode: "abcd1234", Versi: versi}
}

func ikut(t *testing.T, s *Siaran) (<-chan antrean.Keadaan, func()) {
	t.Helper()
	ch, keluar, err := s.Ikut("abcd1234")
	if err != nil {
		t.Fatal(err)
	}
	return ch, keluar
}

func terima(t *testing.T, ch <-chan antrean.Keadaan, mau int64) {
	t.Helper()
	select {
	case k := <-ch:
		if k.Versi != mau {
			t.Errorf("versi %d, mau %d", k.Versi, mau)
		}
	default:
		t.Errorf("tidak ada kiriman, mau versi %d", mau)
	}
}

func kosong(t *testing.T, ch <-chan antrean.Keadaan) {
	t.Helper()
	select {
	case k := <-ch:
		t.Errorf("kiriman tak terduga: versi %d", k.Versi)
	default:
	}
}

func TestSiaranTerbaru(t *testing.T) {
	s := Baru(20)
	ch, keluar := ikut(t, s)
	defer keluar()
	selesai := make(chan struct{})
	go func() {
		defer close(selesai)
		for v := range int64(100) {
			s.Kirim(keadaan(v + 1))
		}
		s.Kirim(antrean.Keadaan{Kode: "lain0000", Versi: 999})
	}()
	select {
	case <-selesai:
	case <-time.After(2 * time.Second):
		t.Fatal("Kirim tertahan")
	}
	terima(t, ch, 100)
	kosong(t, ch)
}

// Dua permintaan bisa menyiarkan dengan urutan terbalik.
func TestSiaranUrutan(t *testing.T) {
	s := Baru(20)
	ch, keluar := ikut(t, s)
	defer keluar()
	s.Kirim(keadaan(5))
	s.Kirim(keadaan(4)) // yang menunggu tidak boleh diganti yang lama
	terima(t, ch, 5)
	s.Kirim(keadaan(4)) // juga setelah yang baru sudah diambil
	kosong(t, ch)
	s.Kirim(keadaan(6))
	terima(t, ch, 6)
}

func TestSiaranBatas(t *testing.T) {
	s := Baru(20)
	var keluar []func()
	for range 20 {
		_, k := ikut(t, s)
		keluar = append(keluar, k)
	}
	if _, _, err := s.Ikut("abcd1234"); !errors.Is(err, ErrPenuh) {
		t.Fatalf("layar ke-21: err = %v, mau ErrPenuh", err)
	}
	if _, k, err := s.Ikut("lain0000"); err != nil {
		t.Fatalf("toko lain: %v", err)
	} else {
		k()
	}
	keluar[0]()
	keluar[0]() // aman dua kali
	_, k := ikut(t, s)
	keluar[0] = k
	if _, _, err := s.Ikut("abcd1234"); !errors.Is(err, ErrPenuh) {
		t.Fatalf("keluar dua kali membuka dua tempat: %v", err)
	}
	for _, k := range keluar {
		k()
	}
	if len(s.toko) != 0 {
		t.Errorf("toko tersisa: %d", len(s.toko))
	}
}
