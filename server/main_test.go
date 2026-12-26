package main

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"github.com/Ravelino-R/Antre/server/internal/antrean"
)

func TestDaftarAsal(t *testing.T) {
	dapat := daftarAsal(" https://ravelino-r.github.io/ , ,http://localhost:5173 / ,/")
	mau := []string{"https://ravelino-r.github.io", "http://localhost:5173"}
	if !reflect.DeepEqual(dapat, mau) {
		t.Errorf("dapat %q, mau %q", dapat, mau)
	}
}

func TestTanpaDatabase(t *testing.T) {
	gudang, tutup := sambungGudang("")
	defer tutup()
	if gudang != nil {
		t.Fatal("DATABASE_URL kosong harus tanpa gudang")
	}
}

// Menyambung tidak boleh terjadi saat menyala.
func TestKolam(t *testing.T) {
	c, err := aturKolam("postgres://u:p@127.0.0.1:1/x?pool_min_conns=3&pool_min_idle_conns=3")
	if err != nil {
		t.Fatal(err)
	}
	if c.MinConns != 0 || c.MinIdleConns != 0 || c.MaxConnIdleTime.Minutes() != 1 {
		t.Errorf("MinConns %d, MinIdleConns %d, MaxConnIdleTime %v", c.MinConns, c.MinIdleConns, c.MaxConnIdleTime)
	}
}

func TestMalas(t *testing.T) {
	panggilan, gagal := 0, errors.New("database mati")
	g := &antrean.Gudang{}
	ambil := malas(func(context.Context) (*antrean.Gudang, error) {
		panggilan++
		if panggilan == 1 {
			return nil, gagal
		}
		return g, nil
	})
	if _, err := ambil(context.Background()); !errors.Is(err, gagal) {
		t.Fatalf("err = %v", err)
	}
	for range 2 {
		if dapat, err := ambil(context.Background()); err != nil || dapat != g {
			t.Fatalf("dapat %p, %v", dapat, err)
		}
	}
	if panggilan != 2 {
		t.Errorf("panggilan = %d, mau 2", panggilan)
	}
}
