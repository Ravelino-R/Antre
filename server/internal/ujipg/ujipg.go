// Package ujipg menyiapkan PostgreSQL untuk tes. Hanya diimpor oleh tes.
package ujipg

import (
	"context"
	"fmt"
	"io"
	"log"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	embeddedpostgres "github.com/fergusstrange/embedded-postgres"
	"github.com/jackc/pgx/v5"
)

// Mulai menyiapkan database kosong untuk satu paket tes. Paket tes berjalan
// bersamaan, jadi tiap paket harus memakai nama berbeda. Kalau DATABASE_UJI
// diisi, database bernama itu dibuat di server tersebut; kalau tidak,
// PostgreSQL sendiri dinyalakan. henti wajib dipanggil setelah tes selesai.
func Mulai(nama string) (alamat string, henti func(), err error) {
	if induk := os.Getenv("DATABASE_UJI"); induk != "" {
		return buatDatabase(induk, nama)
	}

	dir, err := os.MkdirTemp("", "antre-pg-")
	if err != nil {
		return "", nil, err
	}
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		os.RemoveAll(dir)
		return "", nil, err
	}
	port := l.Addr().(*net.TCPAddr).Port
	l.Close()

	pg := embeddedpostgres.NewDatabase(embeddedpostgres.DefaultConfig().
		Version("18.7.0").
		Port(uint32(port)).
		Encoding("UTF8").
		Locale("C").
		RuntimePath(filepath.Join(dir, "runtime")).
		DataPath(filepath.Join(dir, "data")).
		Logger(io.Discard))
	if err := pg.Start(); err != nil {
		os.RemoveAll(dir)
		return "", nil, fmt.Errorf("menyalakan PostgreSQL uji: %w", err)
	}
	henti = func() {
		if err := pg.Stop(); err != nil {
			log.Printf("mematikan PostgreSQL uji: %v", err)
		}
		os.RemoveAll(dir)
	}
	return fmt.Sprintf("postgres://postgres:postgres@127.0.0.1:%d/postgres?sslmode=disable", port), henti, nil
}

// buatDatabase membuat database nama di server induk dan menghapusnya lewat henti.
func buatDatabase(induk, nama string) (string, func(), error) {
	jalankan := func(sql ...string) error {
		ctx, batal := context.WithTimeout(context.Background(), 30*time.Second)
		defer batal()
		c, err := pgx.Connect(ctx, induk)
		if err != nil {
			return err
		}
		defer c.Close(ctx)
		for _, s := range sql {
			if _, err := c.Exec(ctx, s); err != nil {
				return err
			}
		}
		return nil
	}
	aman := pgx.Identifier{nama}.Sanitize()
	hapus := "drop database if exists " + aman + " with (force)"
	if err := jalankan(hapus, "create database "+aman); err != nil {
		return "", nil, fmt.Errorf("membuat database uji: %w", err)
	}
	alamat := induk + " dbname=" + nama // bentuk kunci=nilai
	if strings.Contains(induk, "://") {
		u, err := url.Parse(induk)
		if err != nil {
			return "", nil, fmt.Errorf("membaca DATABASE_UJI: %w", err)
		}
		u.Path = "/" + nama
		alamat = u.String()
	}
	henti := func() {
		if err := jalankan(hapus); err != nil {
			log.Printf("menghapus database uji: %v", err)
		}
	}
	return alamat, henti, nil
}
