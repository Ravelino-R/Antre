package web

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"
)

// jedaDetak bisa diperpendek oleh tes.
var jedaDetak = 25 * time.Second

// langsung mengalirkan keadaan antrean lewat Server-Sent Events.
func (l *layanan) langsung(w http.ResponseWriter, r *http.Request) {
	kode, err := kodeToko(r)
	if err != nil {
		galat(w, r, err)
		return
	}
	g, err := l.siap(r)
	if err != nil {
		galat(w, r, err)
		return
	}
	// Daftar dulu, baru Lihat, supaya tidak ada perubahan yang terlewat.
	baru, keluar, err := l.siaran.Ikut(kode)
	if err != nil {
		galat(w, r, err)
		return
	}
	defer keluar()
	ctx, batal := konteksDB(r)
	k, err := g.Lihat(ctx, kode)
	batal() // hanya untuk Lihat; alirannya sendiri tidak dibatasi
	if err != nil {
		galat(w, r, err)
		return
	}

	h := w.Header()
	h.Set("Content-Type", "text/event-stream")
	h.Set("Cache-Control", "no-cache, no-transform")
	h.Set("X-Accel-Buffering", "no") // minta proxy tidak menahan baris

	kendali := http.NewResponseController(w)
	kirim := func(s string) bool {
		if _, err := io.WriteString(w, s); err != nil {
			return false
		}
		return kendali.Flush() == nil
	}
	data := func(v any) bool {
		b, err := json.Marshal(v)
		return err == nil && kirim(fmt.Sprintf("data: %s\n\n", b))
	}
	// Railway memutus permintaan setelah 15 menit; layar menyambung lagi.
	if !kirim("retry: 2000\n\n") || !data(k) {
		return
	}

	// Selisih dua waktu dari Keadaan, jadi tidak bergantung pada jam server ini.
	berakhir := time.NewTimer(k.Berakhir.Sub(k.Sekarang))
	defer berakhir.Stop()
	detak := time.NewTicker(jedaDetak)
	defer detak.Stop()
	versi := k.Versi
	for {
		select {
		case k := <-baru:
			if k.Versi <= versi {
				continue
			}
			versi = k.Versi
			if !data(k) {
				return
			}
		case <-detak.C:
			if !kirim(": \n\n") {
				return
			}
		case <-berakhir.C:
			return
		case <-r.Context().Done():
			return
		case <-l.berhenti:
			return
		}
	}
}
