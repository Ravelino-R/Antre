// Package web berisi API HTTP Antre.
package web

import (
	"fmt"
	"io"
	"net/http"
	"slices"
	"time"
)

// Pilihan mengatur penangan yang dibuat Baru.
type Pilihan struct {
	AsalDiizinkan []string        // asal browser yang boleh memanggil API
	Berhenti      <-chan struct{} // ditutup saat server dimatikan, untuk mengakhiri SSE
}

// Baru membuat penangan HTTP dengan semua rute.
func Baru(p Pilihan) http.Handler {
	rute := http.NewServeMux()
	rute.HandleFunc("GET /sehat", func(w http.ResponseWriter, _ *http.Request) {
		io.WriteString(w, "ok")
	})
	rute.HandleFunc("GET /uji-langsung", ujiLangsung(p.Berhenti))
	return cors(p.AsalDiizinkan, rute)
}

// cors mengizinkan asal yang terdaftar dan menjawab preflight.
func cors(asal []string, lanjut http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Add("Vary", "Origin")
		boleh := slices.Contains(asal, r.Header.Get("Origin"))
		if boleh {
			h.Set("Access-Control-Allow-Origin", r.Header.Get("Origin"))
		}
		if r.Method == http.MethodOptions {
			if boleh {
				h.Set("Access-Control-Allow-Methods", "GET, POST, PUT")
				h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		lanjut.ServeHTTP(w, r)
	})
}

// jedaUji bisa diperpendek oleh tes.
var jedaUji = 25 * time.Second

// ujiLangsung adalah rute sementara untuk menguji SSE di Render.
func ujiLangsung(berhenti <-chan struct{}) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Type", "text/event-stream")
		h.Set("Cache-Control", "no-cache, no-transform")
		h.Set("X-Accel-Buffering", "no") // minta proxy tidak menahan baris

		kendali := http.NewResponseController(w)
		detak := time.NewTicker(jedaUji)
		defer detak.Stop()
		for {
			if _, err := fmt.Fprintf(w, "data: %s\n\n", time.Now().Format(time.RFC3339)); err != nil {
				return
			}
			if err := kendali.Flush(); err != nil {
				return
			}
			select {
			case <-detak.C:
			case <-r.Context().Done():
				return
			case <-berhenti:
				return
			}
		}
	}
}
