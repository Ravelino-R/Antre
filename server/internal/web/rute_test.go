package web

import (
	"net/http"
	"net/http/httptest"
	"testing"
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
