package antrean

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"unicode/utf8"

	embeddedpostgres "github.com/fergusstrange/embedded-postgres"
	"github.com/jackc/pgx/v5/pgxpool"
)

var alamatUji string

func TestMain(m *testing.M) {
	os.Exit(jalankanTes(m))
}

// jalankanTes dipisah dari TestMain supaya defer tetap jalan sebelum os.Exit.
func jalankanTes(m *testing.M) int {
	if alamatUji = os.Getenv("DATABASE_UJI"); alamatUji != "" {
		return m.Run()
	}

	dir, err := os.MkdirTemp("", "antre-pg-")
	if err != nil {
		log.Print(err)
		return 1
	}
	defer os.RemoveAll(dir)

	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		log.Print(err)
		return 1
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
		log.Printf("menyalakan PostgreSQL uji: %v", err)
		return 1
	}
	defer func() {
		if err := pg.Stop(); err != nil {
			log.Printf("mematikan PostgreSQL uji: %v", err)
		}
	}()

	alamatUji = fmt.Sprintf("postgres://postgres:postgres@127.0.0.1:%d/postgres?sslmode=disable", port)
	return m.Run()
}

type jamUji struct {
	mu   sync.Mutex
	kini time.Time
}

func (j *jamUji) sekarang() time.Time {
	j.mu.Lock()
	defer j.mu.Unlock()
	return j.kini
}

func (j *jamUji) maju(d time.Duration) {
	j.mu.Lock()
	defer j.mu.Unlock()
	j.kini = j.kini.Add(d)
}

type uji struct {
	t     *testing.T
	ctx   context.Context
	g     *Gudang
	jam   *jamUji
	kode  string
	kunci string
	awal  Keadaan
}

func siapkan(t *testing.T) *uji {
	t.Helper()
	ctx, batal := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(batal)
	pool, err := pgxpool.New(ctx, alamatUji)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	jam := &jamUji{kini: time.Now().UTC().Truncate(time.Second)}
	g, err := BaruGudang(ctx, pool, jam.sekarang)
	if err != nil {
		t.Fatal(err)
	}
	kunci, k, err := g.BuatToko(ctx)
	if err != nil {
		t.Fatal(err)
	}
	return &uji{t: t, ctx: ctx, g: g, jam: jam, kode: k.Kode, kunci: kunci, awal: k}
}

func (u *uji) harus(k Keadaan, err error) Keadaan {
	u.t.Helper()
	if err != nil {
		u.t.Fatal(err)
	}
	return k
}

func (u *uji) lihat() Keadaan {
	u.t.Helper()
	return u.harus(u.g.Lihat(u.ctx, u.kode))
}

func (u *uji) ambil(kunciHP, nama string) int {
	u.t.Helper()
	n, _, err := u.g.Ambil(u.ctx, u.kode, kunciHP, nama)
	if err != nil {
		u.t.Fatal(err)
	}
	return n
}

func (u *uji) salah(err, want error) {
	u.t.Helper()
	if !errors.Is(err, want) {
		u.t.Errorf("err = %v, want %v", err, want)
	}
}

func nomorMenunggu(k Keadaan) []int {
	hasil := []int{}
	for _, t := range k.Menunggu {
		hasil = append(hasil, t.Nomor)
	}
	return hasil
}

// nomorKursi mengembalikan nomor yang sedang dilayani kursi, atau 0.
func nomorKursi(k Keadaan, kursi int) int {
	if n := k.Kursi[kursi-1].Nomor; n != nil {
		return *n
	}
	return 0
}

func kursiBuka(k Keadaan) []bool {
	hasil := []bool{}
	for _, c := range k.Kursi {
		hasil = append(hasil, c.Buka)
	}
	return hasil
}

func TestIsiAwal(t *testing.T) {
	u := siapkan(t)
	k := u.lihat()
	if !reflect.DeepEqual(k, u.awal) {
		t.Errorf("Lihat = %+v, BuatToko = %+v", k, u.awal)
	}
	if len(k.Kode) != 8 || strings.Trim(k.Kode, "abcdefghijklmnopqrstuvwxyz0123456789") != "" {
		t.Errorf("kode = %q", k.Kode)
	}
	if !reflect.DeepEqual(kursiBuka(k), []bool{true, true, false, false}) {
		t.Errorf("kursi buka = %v", kursiBuka(k))
	}
	for i, c := range k.Kursi {
		if c.Kursi != i+1 {
			t.Errorf("Kursi[%d].Kursi = %d", i, c.Kursi)
		}
	}
	if nomorKursi(k, 1) != 11 || nomorKursi(k, 2) != 0 {
		t.Errorf("kursi 1 = %d, kursi 2 = %d", nomorKursi(k, 1), nomorKursi(k, 2))
	}
	if got := nomorMenunggu(k); !reflect.DeepEqual(got, []int{12, 13, 14}) {
		t.Errorf("menunggu = %v", got)
	}
	t0 := u.jam.sekarang()
	if !k.Sekarang.Equal(t0) || !k.Berakhir.Equal(t0.Add(24*time.Hour)) {
		t.Errorf("sekarang = %v, berakhir = %v", k.Sekarang, k.Berakhir)
	}
	for i, want := range []time.Duration{0, 25 * m, 25 * m} {
		if got := k.Menunggu[i].Giliran.Sub(t0); got != want {
			t.Errorf("giliran %d = %v, want %v", k.Menunggu[i].Nomor, got, want)
		}
	}
	b, err := json.Marshal(k)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(b), `"dilewati":[]`) {
		t.Errorf("JSON = %s", b)
	}
}

func TestLimaLayananTerakhir(t *testing.T) {
	u := siapkan(t)
	// Nomor 11 selesai setelah 60 menit, lalu lima layanan 10 menit: hanya lima terakhir dihitung.
	u.jam.maju(60 * m)
	u.harus(u.g.Selesai(u.ctx, u.kode, u.kunci, 11))
	for i := range 5 {
		u.ambil(fmt.Sprintf("hp-%d", i), "")
		n := nomorKursi(u.harus(u.g.Panggil(u.ctx, u.kode, u.kunci, 1)), 1)
		u.jam.maju(10 * m)
		u.harus(u.g.Selesai(u.ctx, u.kode, u.kunci, n))
	}
	k := u.lihat()
	// Dua kursi kosong, rata 10 menit: 0, 0, 10.
	for i, want := range []time.Duration{0, 0, 10 * m} {
		if got := k.Menunggu[i].Giliran.Sub(k.Sekarang); got != want {
			t.Errorf("giliran ke-%d = %v, want %v", i, got, want)
		}
	}
}

func TestPanggilBersamaan(t *testing.T) {
	u := siapkan(t)
	u.harus(u.g.Selesai(u.ctx, u.kode, u.kunci, 11))
	u.harus(u.g.AturKursi(u.ctx, u.kode, u.kunci, 3, true))
	u.harus(u.g.AturKursi(u.ctx, u.kode, u.kunci, 4, true))
	for i := range 17 {
		u.ambil(fmt.Sprintf("hp-%d", i), "")
	}
	if n := len(u.lihat().Menunggu); n != 20 {
		t.Fatalf("menunggu = %d, want 20", n)
	}

	terpanggil := map[int]bool{}
	for putaran := range 5 {
		var wg sync.WaitGroup
		var nomor [4]int
		var galat [4]error
		mulai := make(chan struct{})
		for i := range 4 {
			wg.Add(1)
			go func() {
				defer wg.Done()
				<-mulai
				k, err := u.g.Panggil(u.ctx, u.kode, u.kunci, i+1)
				if galat[i] = err; err == nil {
					nomor[i] = nomorKursi(k, i+1)
				}
			}()
		}
		close(mulai)
		wg.Wait()

		for i := range 4 {
			if galat[i] != nil {
				t.Fatalf("putaran %d kursi %d: %v", putaran, i+1, galat[i])
			}
			if terpanggil[nomor[i]] {
				t.Fatalf("putaran %d: nomor %d dipanggil dua kali %v", putaran, nomor[i], nomor)
			}
			terpanggil[nomor[i]] = true
		}
		for i := range 4 {
			u.harus(u.g.Selesai(u.ctx, u.kode, u.kunci, nomor[i]))
		}
	}
	if len(terpanggil) != 20 {
		t.Errorf("nomor berbeda = %d, want 20", len(terpanggil))
	}
	for n := 12; n <= 31; n++ {
		if !terpanggil[n] {
			t.Errorf("nomor %d tidak pernah dipanggil", n)
		}
	}
}

func TestAmbilBerulang(t *testing.T) {
	u := siapkan(t)
	serentak := func(kunciHP func(int) string) []int {
		var wg sync.WaitGroup
		nomor := make([]int, 10)
		for i := range 10 {
			wg.Add(1)
			go func() {
				defer wg.Done()
				n, _, err := u.g.Ambil(u.ctx, u.kode, kunciHP(i), "")
				if err != nil {
					t.Error(err)
				}
				nomor[i] = n
			}()
		}
		wg.Wait()
		return nomor
	}

	for _, n := range serentak(func(int) string { return "satu-hp" }) {
		if n != 15 {
			t.Errorf("kunci sama: nomor = %d, want 15", n)
		}
	}
	got := serentak(func(i int) string { return fmt.Sprintf("hp-%d", i) })
	slices.Sort(got)
	if want := []int{16, 17, 18, 19, 20, 21, 22, 23, 24, 25}; !reflect.DeepEqual(got, want) {
		t.Errorf("kunci berbeda: %v, want %v", got, want)
	}
}

func TestPanggilDuaKali(t *testing.T) {
	u := siapkan(t)
	pertama := u.harus(u.g.Panggil(u.ctx, u.kode, u.kunci, 2))
	_, err := u.g.Panggil(u.ctx, u.kode, u.kunci, 2)
	u.salah(err, ErrKursi)
	k := u.lihat()
	if !reflect.DeepEqual(k, pertama) {
		t.Errorf("keadaan berubah: %+v, want %+v", k, pertama)
	}
	if got := nomorMenunggu(k); !reflect.DeepEqual(got, []int{13, 14}) {
		t.Errorf("menunggu = %v", got)
	}
}

func TestStatus(t *testing.T) {
	u := siapkan(t)
	u.harus(u.g.Selesai(u.ctx, u.kode, u.kunci, 11))
	_, err := u.g.Selesai(u.ctx, u.kode, u.kunci, 11)
	u.salah(err, ErrStatus)

	n := u.ambil("hp", "")
	for range 4 { // 12, 13, 14, lalu n
		k := u.harus(u.g.Panggil(u.ctx, u.kode, u.kunci, 1))
		if got := nomorKursi(k, 1); got == n {
			_, err = u.g.Batal(u.ctx, u.kode, "hp", n)
			u.salah(err, ErrStatus)
			u.harus(u.g.Selesai(u.ctx, u.kode, u.kunci, got))
		} else {
			u.harus(u.g.Selesai(u.ctx, u.kode, u.kunci, got))
		}
	}
	_, err = u.g.Panggil(u.ctx, u.kode, u.kunci, 1)
	u.salah(err, ErrKosong)
	// Kursi diperiksa sebelum antrean.
	for _, kursi := range []int{0, 3, 5} {
		_, err = u.g.Panggil(u.ctx, u.kode, u.kunci, kursi)
		u.salah(err, ErrKursi)
		_, err = u.g.PanggilUlang(u.ctx, u.kode, u.kunci, kursi, n)
		u.salah(err, ErrKursi)
	}
	_, err = u.g.PanggilUlang(u.ctx, u.kode, u.kunci, 1, n)
	u.salah(err, ErrStatus)

	// Nomor yang tidak ada.
	_, err = u.g.Selesai(u.ctx, u.kode, u.kunci, 999)
	u.salah(err, ErrStatus)
	_, err = u.g.Lewati(u.ctx, u.kode, u.kunci, 999)
	u.salah(err, ErrStatus)
	_, err = u.g.PanggilUlang(u.ctx, u.kode, u.kunci, 1, 999)
	u.salah(err, ErrStatus)
	_, err = u.g.Batal(u.ctx, u.kode, "hp", 999)
	u.salah(err, ErrKunci)

	baru := u.ambil("hp-batal", "")
	k := u.harus(u.g.Batal(u.ctx, u.kode, "hp-batal", baru))
	if len(k.Menunggu) != 0 {
		t.Errorf("menunggu setelah batal = %v", nomorMenunggu(k))
	}
}

func TestLewati(t *testing.T) {
	u := siapkan(t)
	k := u.harus(u.g.Lewati(u.ctx, u.kode, u.kunci, 11))
	if !reflect.DeepEqual(k.Dilewati, []int{11}) || nomorKursi(k, 1) != 0 {
		t.Fatalf("dilewati = %v, kursi 1 = %d", k.Dilewati, nomorKursi(k, 1))
	}
	_, err := u.g.Lewati(u.ctx, u.kode, u.kunci, 11)
	u.salah(err, ErrStatus)

	u.harus(u.g.Panggil(u.ctx, u.kode, u.kunci, 1))
	_, err = u.g.PanggilUlang(u.ctx, u.kode, u.kunci, 1, 11)
	u.salah(err, ErrKursi)
	k = u.harus(u.g.PanggilUlang(u.ctx, u.kode, u.kunci, 2, 11))
	if len(k.Dilewati) != 0 || nomorKursi(k, 2) != 11 {
		t.Errorf("dilewati = %v, kursi 2 = %d", k.Dilewati, nomorKursi(k, 2))
	}
}

func TestKursi(t *testing.T) {
	u := siapkan(t)
	atur := func(kursi int, buka bool) (Keadaan, error) {
		return u.g.AturKursi(u.ctx, u.kode, u.kunci, kursi, buka)
	}
	_, err := atur(1, false) // sedang melayani
	u.salah(err, ErrKursi)
	for _, kursi := range []int{0, 5} {
		_, err = atur(kursi, true)
		u.salah(err, ErrKursi)
	}
	k := u.harus(atur(2, false))
	if !reflect.DeepEqual(kursiBuka(k), []bool{true, false, false, false}) {
		t.Errorf("kursi buka = %v", kursiBuka(k))
	}
	u.harus(u.g.Selesai(u.ctx, u.kode, u.kunci, 11))
	_, err = atur(1, false) // kursi terbuka terakhir
	u.salah(err, ErrKursi)
	k = u.harus(atur(4, true))
	if !reflect.DeepEqual(kursiBuka(k), []bool{true, false, false, true}) {
		t.Errorf("kursi buka = %v", kursiBuka(k))
	}
}

func TestKunci(t *testing.T) {
	u := siapkan(t)
	u.ambil("hp-saya", "")
	sebelum := u.lihat()
	const salah = "kunci-salah"
	aksi := map[string]func() error{
		"Panggil": func() error { _, err := u.g.Panggil(u.ctx, u.kode, salah, 2); return err },
		// Kunci diperiksa sebelum aturan.
		"PanggilUlang": func() error { _, err := u.g.PanggilUlang(u.ctx, u.kode, salah, 9, 11); return err },
		"Selesai":      func() error { _, err := u.g.Selesai(u.ctx, u.kode, salah, 11); return err },
		"Lewati":       func() error { _, err := u.g.Lewati(u.ctx, u.kode, salah, 11); return err },
		"AturKursi":    func() error { _, err := u.g.AturKursi(u.ctx, u.kode, salah, 3, true); return err },
		"Nama":         func() error { _, err := u.g.Nama(u.ctx, u.kode, salah); return err },
		"Batal":        func() error { _, err := u.g.Batal(u.ctx, u.kode, "hp-lain", 15); return err },
	}
	for nama, f := range aksi {
		if err := f(); !errors.Is(err, ErrKunci) {
			t.Errorf("%s: err = %v, want ErrKunci", nama, err)
		}
	}
	if k := u.lihat(); !reflect.DeepEqual(k, sebelum) {
		t.Errorf("keadaan berubah: %+v, want %+v", k, sebelum)
	}
}

func TestPenuh(t *testing.T) {
	u := siapkan(t)
	for i := range 96 { // 4 isi awal + 96 = 100
		u.ambil(fmt.Sprintf("hp-%d", i), "")
	}
	_, _, err := u.g.Ambil(u.ctx, u.kode, "hp-ke-101", "")
	u.salah(err, ErrPenuh)
	if n := u.ambil("hp-0", ""); n != 15 {
		t.Errorf("ulang saat penuh = %d, want 15", n)
	}
	u.harus(u.g.Batal(u.ctx, u.kode, "hp-0", 15))
	if n := u.ambil("hp-0", ""); n != 15 {
		t.Errorf("ulang setelah batal = %d, want 15", n)
	}
	_, _, err = u.g.Ambil(u.ctx, u.kode, "hp-ke-101", "")
	u.salah(err, ErrPenuh)
}

func TestBerakhir(t *testing.T) {
	u := siapkan(t)
	u.jam.maju(24*time.Hour - time.Second)
	u.lihat()
	u.jam.maju(time.Second)

	_, err := u.g.Lihat(u.ctx, u.kode)
	u.salah(err, ErrBerakhir)
	_, _, err = u.g.Ambil(u.ctx, u.kode, "hp", "")
	u.salah(err, ErrBerakhir)
	_, err = u.g.Selesai(u.ctx, u.kode, "kunci-salah", 11) // toko diperiksa sebelum kunci
	u.salah(err, ErrBerakhir)
	_, err = u.g.Nama(u.ctx, u.kode, u.kunci)
	u.salah(err, ErrBerakhir)

	if _, _, err := u.g.BuatToko(u.ctx); err != nil {
		t.Fatal(err)
	}
	_, err = u.g.Lihat(u.ctx, u.kode)
	u.salah(err, ErrTidakAda)
	_, err = u.g.Panggil(u.ctx, u.kode, u.kunci, 2)
	u.salah(err, ErrTidakAda)
	_, err = u.g.Nama(u.ctx, u.kode, u.kunci)
	u.salah(err, ErrTidakAda)
}

func TestNama(t *testing.T) {
	u := siapkan(t)
	panjang := u.ambil("hp-1", strings.Repeat("😀", 200))
	html := u.ambil("hp-2", "  <b>Budi</b>  ")
	kotor := u.ambil("hp-3", "A\x00n\xffi")
	nama, err := u.g.Nama(u.ctx, u.kode, u.kunci)
	if err != nil {
		t.Fatal(err)
	}
	if got := nama[panjang]; got != strings.Repeat("😀", 30) || utf8.RuneCountInString(got) != 30 {
		t.Errorf("nama panjang = %q", got)
	}
	if nama[html] != "<b>Budi</b>" || nama[kotor] != "Ani" {
		t.Errorf("nama = %q, %q", nama[html], nama[kotor])
	}
	if nama[11] == "" {
		t.Error("isi awal tanpa nama")
	}
	b, err := json.Marshal(u.lihat())
	if err != nil {
		t.Fatal(err)
	}
	for n, s := range nama {
		if strings.Contains(string(b), s) || strings.Contains(string(b), "Budi") {
			t.Errorf("JSON memuat nama nomor %d: %s", n, b)
		}
	}
}

func TestVersi(t *testing.T) {
	u := siapkan(t)
	versi := u.awal.Versi
	naik := func(aksi string, k Keadaan, err error) {
		t.Helper()
		u.harus(k, err)
		versi++
		if k.Versi != versi || u.lihat().Versi != versi {
			t.Fatalf("%s: versi = %d, want %d", aksi, k.Versi, versi)
		}
	}
	tetap := func(aksi string) {
		t.Helper()
		if got := u.lihat().Versi; got != versi {
			t.Fatalf("%s: versi = %d, want %d", aksi, got, versi)
		}
	}

	n, k, err := u.g.Ambil(u.ctx, u.kode, "hp", "")
	naik("Ambil", k, err)
	ulang, k, err := u.g.Ambil(u.ctx, u.kode, "hp", "")
	u.harus(k, err)
	if ulang != n || k.Versi != versi {
		t.Fatalf("Ambil berulang: nomor %d versi %d", ulang, k.Versi)
	}
	tetap("Ambil berulang")

	k, err = u.g.Batal(u.ctx, u.kode, "hp", n)
	naik("Batal", k, err)
	k, err = u.g.Panggil(u.ctx, u.kode, u.kunci, 2)
	naik("Panggil", k, err)
	k, err = u.g.Lewati(u.ctx, u.kode, u.kunci, 12)
	naik("Lewati", k, err)
	k, err = u.g.PanggilUlang(u.ctx, u.kode, u.kunci, 2, 12)
	naik("PanggilUlang", k, err)
	k, err = u.g.Selesai(u.ctx, u.kode, u.kunci, 12)
	naik("Selesai", k, err)
	k, err = u.g.AturKursi(u.ctx, u.kode, u.kunci, 3, true)
	naik("AturKursi", k, err)

	for _, buka := range []struct {
		kursi int
		buka  bool
	}{{3, true}, {4, false}, {1, true}} {
		k = u.harus(u.g.AturKursi(u.ctx, u.kode, u.kunci, buka.kursi, buka.buka))
		if k.Versi != versi {
			t.Fatalf("AturKursi tanpa perubahan: versi = %d, want %d", k.Versi, versi)
		}
	}
	tetap("AturKursi tanpa perubahan")

	_, err = u.g.Selesai(u.ctx, u.kode, u.kunci, 12)
	u.salah(err, ErrStatus)
	tetap("aksi gagal")
}
