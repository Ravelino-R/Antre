package web

import (
	"net"
	"net/http"
	"net/netip"
	"slices"
	"sync"
	"time"
)

const (
	maksDemo = 10
	jendela  = time.Hour
)

// batasIP membatasi demo baru per alamat IP dalam jendela geser, di memori.
type batasIP struct {
	mu      sync.Mutex
	jam     func() time.Time
	catatan map[string][]time.Time
	disapu  time.Time
}

func baruBatas(jam func() time.Time) *batasIP {
	return &batasIP{jam: jam, catatan: map[string][]time.Time{}}
}

// boleh mencatat satu permintaan kalau ip belum mencapai batas.
func (b *batasIP) boleh(ip string) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	kini := b.jam()
	basi := func(t time.Time) bool { return kini.Sub(t) >= jendela }
	// Sekali per jendela, buang alamat yang semua catatannya sudah basi.
	if basi(b.disapu) {
		for k, v := range b.catatan {
			if basi(v[len(v)-1]) {
				delete(b.catatan, k)
			}
		}
		b.disapu = kini
	}
	v := slices.DeleteFunc(b.catatan[ip], basi)
	boleh := len(v) < maksDemo
	if boleh {
		v = append(v, kini)
	}
	b.catatan[ip] = v
	return boleh
}

// alamatIP mengembalikan IP pengunjung.
//
// Di Railway, IP pengunjung ada di X-Real-IP ("X-Real-IP for identifying
// client's remote IP", https://docs.railway.com/networking/public-networking/specs-and-limits).
// Dokumentasi resmi tidak membahas pemalsuan; moderator forum Railway menyatakan
// X-Real-IP ditimpa di tepi jaringan, jadi kiriman klien tidak sampai ke server
// (https://station.railway.com/questions/which-client-address-headers-does-the-ra-fb9e36d7).
// X-Forwarded-For tidak dipakai: isinya rantai yang susunannya tidak dijamin.
// Tanpa header itu, misalnya saat dijalankan lokal, dipakai RemoteAddr.
func alamatIP(r *http.Request) string {
	if ip, err := netip.ParseAddr(r.Header.Get("X-Real-IP")); err == nil {
		return ip.String()
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
