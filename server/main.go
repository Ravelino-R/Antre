// Server Antre.
package main

import (
	"cmp"
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/Ravelino-R/Antre/server/internal/antrean"
	"github.com/Ravelino-R/Antre/server/internal/web"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	gudang, tutup := sambungGudang(os.Getenv("DATABASE_URL"))
	defer tutup()

	berhenti := make(chan struct{})
	// Tanpa WriteTimeout, karena akan memutus sambungan SSE.
	server := &http.Server{
		Addr: ":" + cmp.Or(os.Getenv("PORT"), "8080"),
		Handler: web.Baru(web.Pilihan{
			AsalDiizinkan: daftarAsal(os.Getenv("ASAL")),
			Berhenti:      berhenti,
			Gudang:        gudang,
		}),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}
	server.RegisterOnShutdown(func() { close(berhenti) })

	sinyal, lepas := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer lepas()
	go func() {
		log.Printf("mendengarkan di %s", server.Addr)
		if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()
	<-sinyal.Done()
	lepas() // sinyal kedua langsung mematikan proses

	batas, batal := context.WithTimeout(context.Background(), 10*time.Second)
	defer batal()
	if err := server.Shutdown(batas); err != nil {
		log.Printf("gagal berhenti dengan rapi: %v", err)
	}
}

// daftarAsal memecah isi ASAL. Header Origin tidak pernah berakhir dengan "/".
func daftarAsal(isi string) []string {
	var asal []string
	for _, a := range strings.Split(isi, ",") {
		if a = strings.TrimRight(strings.TrimSpace(a), "/ "); a != "" {
			asal = append(asal, a)
		}
	}
	return asal
}

// aturKolam membuat kolam yang tidak menahan sambungan menganggur, supaya Railway
// dan Neon bisa tidur. Sambungan ditutup 1 sampai 2 menit setelah terakhir dipakai
// (pemeriksaan berkala pgxpool hanya menutup, tidak menyentuh database), dan
// tanpa MinConns tidak ada yang dibuat lagi, juga setelah MaxConnLifetime.
func aturKolam(alamat string) (*pgxpool.Config, error) {
	c, err := pgxpool.ParseConfig(alamat)
	if err != nil {
		return nil, err
	}
	c.MinConns = 0
	c.MinIdleConns = 0
	c.MaxConnIdleTime = time.Minute
	return c, nil
}

// sambungGudang menyiapkan database tanpa menyambungnya. Gudang nil berarti
// server berjalan tanpa database.
func sambungGudang(alamat string) (func(context.Context) (*antrean.Gudang, error), func()) {
	tanpa := func() {}
	if alamat == "" {
		log.Print("DATABASE_URL kosong: /api/ dijawab 503")
		return nil, tanpa
	}
	c, err := aturKolam(alamat)
	if err != nil {
		log.Print("DATABASE_URL tidak bisa dibaca: /api/ dijawab 503")
		return nil, tanpa
	}
	pool, err := pgxpool.NewWithConfig(context.Background(), c)
	if err != nil {
		log.Printf("menyiapkan kolam database: %v", err)
		return nil, tanpa
	}
	return malas(func(ctx context.Context) (*antrean.Gudang, error) {
		return antrean.BaruGudang(ctx, pool, time.Now)
	}), pool.Close
}

// malas memanggil buka saat pertama dibutuhkan, dan mencobanya lagi pada
// permintaan berikutnya selama masih gagal.
func malas(buka func(context.Context) (*antrean.Gudang, error)) func(context.Context) (*antrean.Gudang, error) {
	var mu sync.Mutex
	var g *antrean.Gudang
	return func(ctx context.Context) (*antrean.Gudang, error) {
		mu.Lock()
		defer mu.Unlock()
		if g != nil {
			return g, nil
		}
		// Tidak ikut batal saat pengunjung pergi; Neon yang tidur butuh beberapa detik.
		ctx, batal := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
		defer batal()
		baru, err := buka(ctx)
		if err != nil {
			return nil, err
		}
		g = baru
		return g, nil
	}
}
