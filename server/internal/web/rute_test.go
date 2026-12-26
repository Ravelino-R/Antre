package web

import (
	"bufio"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const asalUji = "https://ravelino-r.github.io"

func minta(metode, alamat string, kepala map[string]string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(metode, alamat, nil)
	for k, v := range kepala {
		r.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	Baru(Pilihan{AsalDiizinkan: []string{asalUji}}).ServeHTTP(w, r)
	return w
}

func TestSehat(t *testing.T) {
	w := minta("GET", "/sehat", nil)
	if w.Code != http.StatusOK || w.Body.String() != "ok" {
		t.Fatalf("dapat %d %q, mau 200 \"ok\"", w.Code, w.Body.String())
	}
}

func TestAsal(t *testing.T) {
	for asal, mau := range map[string]string{asalUji: asalUji, "https://jahat.example": ""} {
		w := minta("GET", "/sehat", map[string]string{"Origin": asal})
		if dapat := w.Header().Get("Access-Control-Allow-Origin"); dapat != mau {
			t.Errorf("asal %s: Allow-Origin %q, mau %q", asal, dapat, mau)
		}
		if w.Header().Get("Vary") != "Origin" {
			t.Errorf("asal %s: Vary %q, mau Origin", asal, w.Header().Get("Vary"))
		}
	}
}

func TestPreflight(t *testing.T) {
	for asal, boleh := range map[string]bool{asalUji: true, "https://jahat.example": false} {
		w := minta("OPTIONS", "/sehat", map[string]string{
			"Origin":                        asal,
			"Access-Control-Request-Method": "PUT",
		})
		if w.Code != http.StatusNoContent {
			t.Errorf("asal %s: status %d, mau 204", asal, w.Code)
		}
		metode, kepala := "", ""
		if boleh {
			metode, kepala = "GET, POST, PUT", "Authorization, Content-Type"
		}
		if dapat := w.Header().Get("Access-Control-Allow-Methods"); dapat != metode {
			t.Errorf("asal %s: Allow-Methods %q, mau %q", asal, dapat, metode)
		}
		if dapat := w.Header().Get("Access-Control-Allow-Headers"); dapat != kepala {
			t.Errorf("asal %s: Allow-Headers %q, mau %q", asal, dapat, kepala)
		}
	}
}

// sambungUji membuka /uji-langsung; selesai ditutup saat penangan berhenti.
func sambungUji(t *testing.T, ctx context.Context, p Pilihan) (*http.Response, <-chan struct{}) {
	t.Helper()
	h := Baru(p)
	selesai := make(chan struct{})
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer close(selesai)
		h.ServeHTTP(w, r)
	}))
	t.Cleanup(s.Close)
	ctx, batal := context.WithTimeout(ctx, 5*time.Second)
	t.Cleanup(batal)
	r, _ := http.NewRequestWithContext(ctx, "GET", s.URL+"/uji-langsung", nil)
	jawab, err := http.DefaultClient.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { jawab.Body.Close() })
	return jawab, selesai
}

func tungguSelesai(t *testing.T, selesai <-chan struct{}) {
	t.Helper()
	select {
	case <-selesai:
	case <-time.After(2 * time.Second):
		t.Fatal("penangan tidak berhenti")
	}
}

func bacaKejadian(t *testing.T, b *bufio.Reader) {
	t.Helper()
	baris, err := b.ReadString('\n')
	if err != nil || !strings.HasPrefix(baris, "data: ") {
		t.Fatalf("baris %q, err %v", baris, err)
	}
	if _, err := b.ReadString('\n'); err != nil {
		t.Fatal(err)
	}
}

func TestUjiLangsung(t *testing.T) {
	ctx, putus := context.WithCancel(context.Background())
	defer putus()
	// Jeda bawaan 25 detik, jadi kejadian pertama harus datang tanpa menunggu.
	jawab, selesai := sambungUji(t, ctx, Pilihan{})
	for k, mau := range map[string]string{
		"Content-Type":      "text/event-stream",
		"Cache-Control":     "no-cache, no-transform",
		"X-Accel-Buffering": "no",
	} {
		if dapat := jawab.Header.Get(k); dapat != mau {
			t.Errorf("%s %q, mau %q", k, dapat, mau)
		}
	}
	bacaKejadian(t, bufio.NewReader(jawab.Body))
	putus()
	tungguSelesai(t, selesai)
}

func TestUjiLangsungBerkala(t *testing.T) {
	if jedaUji != 25*time.Second {
		t.Fatalf("jeda %v, mau 25s", jedaUji)
	}
	jedaUji = 10 * time.Millisecond
	t.Cleanup(func() { jedaUji = 25 * time.Second })
	berhenti := make(chan struct{})
	jawab, selesai := sambungUji(t, context.Background(), Pilihan{Berhenti: berhenti})
	b := bufio.NewReader(jawab.Body)
	for range 3 {
		bacaKejadian(t, b)
	}
	close(berhenti) // server dimatikan
	tungguSelesai(t, selesai)
	if _, err := io.ReadAll(b); err != nil {
		t.Fatal(err)
	}
}
