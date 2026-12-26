// Package siaran menyimpan layar yang tersambung dan mengirimi mereka keadaan terbaru.
package siaran

import (
	"errors"
	"sync"

	"github.com/Ravelino-R/Antre/server/internal/antrean"
)

// ErrPenuh berarti barbershop sudah punya layar sebanyak batas.
var ErrPenuh = errors.New("terlalu banyak layar tersambung")

type penerima struct {
	saluran chan antrean.Keadaan // berukuran 1: hanya yang terbaru yang menunggu
	versi   int64                // versi terbaru yang pernah dimasukkan
}

// Siaran adalah daftar penerima per kode barbershop.
type Siaran struct {
	mu    sync.Mutex
	batas int
	toko  map[string]map[*penerima]struct{}
}

// Baru membuat Siaran dengan paling banyak batas penerima per barbershop.
func Baru(batas int) *Siaran {
	return &Siaran{batas: batas, toko: map[string]map[*penerima]struct{}{}}
}

// Ikut mendaftarkan penerima baru. Fungsi keluar aman dipanggil dua kali.
func (s *Siaran) Ikut(kode string) (<-chan antrean.Keadaan, func(), error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.toko[kode]) >= s.batas {
		return nil, nil, ErrPenuh
	}
	if s.toko[kode] == nil {
		s.toko[kode] = map[*penerima]struct{}{}
	}
	p := &penerima{saluran: make(chan antrean.Keadaan, 1)}
	s.toko[kode][p] = struct{}{}
	keluar := func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		delete(s.toko[kode], p)
		if len(s.toko[kode]) == 0 {
			delete(s.toko, kode)
		}
	}
	return p.saluran, keluar, nil
}

// Kirim memberikan k ke semua penerima barbershopnya tanpa pernah tertahan.
// Versi yang tidak lebih baru dari kiriman sebelumnya dibuang, karena dua
// permintaan bisa menyiarkan dengan urutan terbalik.
func (s *Siaran) Kirim(k antrean.Keadaan) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for p := range s.toko[k.Kode] {
		if k.Versi <= p.versi {
			continue
		}
		p.versi = k.Versi
		select {
		case <-p.saluran: // buang yang lama
		default:
		}
		p.saluran <- k // tidak tertahan: hanya Kirim yang mengisi, di bawah kunci
	}
}
