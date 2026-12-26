package main

import (
	"context"
	"errors"
	"reflect"
	"sync/atomic"
	"testing"
	"time"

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

// menunggu memberi tanda saat pemanggil mulai menunggu ctx.
type menunggu struct {
	context.Context
	tanda chan struct{}
}

func (m menunggu) Done() <-chan struct{} {
	m.tanda <- struct{}{}
	return m.Context.Done()
}

// Semua yang datang selama satu percobaan berbagi hasilnya.
func TestMalasBersamaan(t *testing.T) {
	const orang = 5
	var panggilan atomic.Int32
	lepas := make(chan struct{})
	gagal := errors.New("database mati")
	ambil := malas(func(context.Context) (*antrean.Gudang, error) {
		panggilan.Add(1)
		<-lepas
		return nil, gagal
	})

	hasil := make(chan error, orang)
	tanda := make(chan struct{}, 100)
	for range orang {
		go func() {
			_, err := ambil(menunggu{context.Background(), tanda})
			hasil <- err
		}()
	}
	batas := time.After(time.Second)
tunggu:
	for range orang {
		select {
		case <-tanda:
		case <-batas:
			break tunggu
		}
	}

	// Yang pergi tidak ikut menunggu percobaan selesai.
	ctx, putus := context.WithCancel(context.Background())
	putus()
	pergi := make(chan error, 1)
	go func() {
		_, err := ambil(ctx)
		pergi <- err
	}()
	select {
	case err := <-pergi:
		if !errors.Is(err, context.Canceled) {
			t.Errorf("yang pergi: %v", err)
		}
	case <-time.After(time.Second):
		t.Error("yang pergi masih tertahan")
	}

	close(lepas)
	for range orang {
		if err := <-hasil; !errors.Is(err, gagal) {
			t.Errorf("err = %v", err)
		}
	}
	if n := panggilan.Load(); n != 1 {
		t.Errorf("percobaan = %d, mau 1", n)
	}
	ambil(context.Background()) // permintaan berikutnya mencoba lagi
	if n := panggilan.Load(); n != 2 {
		t.Errorf("percobaan setelah gagal = %d, mau 2", n)
	}
}
