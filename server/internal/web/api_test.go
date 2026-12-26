package web

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Ravelino-R/Antre/server/internal/antrean"
	"github.com/Ravelino-R/Antre/server/internal/siaran"
	"github.com/Ravelino-R/Antre/server/internal/ujipg"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const hpUji = "kunci-hp-uji-0001"

var alamatUji string

func TestMain(m *testing.M) {
	os.Exit(jalankanTes(m))
}

func jalankanTes(m *testing.M) int {
	alamat, henti, err := ujipg.Mulai("antre_uji_web")
	if err != nil {
		log.Print(err)
		return 1
	}
	defer henti()
	alamatUji = alamat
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
	t        *testing.T
	s        *httptest.Server
	pool     *pgxpool.Pool
	g        *antrean.Gudang
	jam      *jamUji
	siaran   *siaran.Siaran
	berhenti chan struct{}
	saatJam  atomic.Pointer[func()] // dijalankan sekali saat Gudang membaca jam
	kode     string
	kunci    string
}

// siapkan menyalakan API dengan satu toko contoh.
func siapkan(t *testing.T) *uji {
	t.Helper()
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, alamatUji)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	u := &uji{
		t:        t,
		pool:     pool,
		jam:      &jamUji{kini: time.Now().UTC().Truncate(time.Second)},
		siaran:   siaran.Baru(20),
		berhenti: make(chan struct{}),
	}
	u.g, err = antrean.BaruGudang(ctx, pool, func() time.Time {
		if f := u.saatJam.Swap(nil); f != nil {
			(*f)()
		}
		return u.jam.sekarang()
	})
	if err != nil {
		t.Fatal(err)
	}
	u.s = httptest.NewServer(Baru(Pilihan{
		Gudang:   func(context.Context) (*antrean.Gudang, error) { return u.g, nil },
		Siaran:   u.siaran,
		Berhenti: u.berhenti,
		Jam:      u.jam.sekarang,
	}))
	t.Cleanup(u.s.Close)
	kunci, k, err := u.g.BuatToko(ctx)
	if err != nil {
		t.Fatal(err)
	}
	u.kunci, u.kode = kunci, k.Kode
	return u
}

func (u *uji) toko(akhiran string) string { return "/api/toko/" + u.kode + akhiran }

func (u *uji) minta(metode, jalur, kunci, isi string, kepala ...string) (int, string) {
	u.t.Helper()
	ctx, batal := context.WithTimeout(context.Background(), 5*time.Second)
	defer batal()
	r, err := http.NewRequestWithContext(ctx, metode, u.s.URL+jalur, strings.NewReader(isi))
	if err != nil {
		u.t.Fatal(err)
	}
	if kunci != "" {
		r.Header.Set("Authorization", "Bearer "+kunci)
	}
	for i := 0; i+1 < len(kepala); i += 2 {
		r.Header.Set(kepala[i], kepala[i+1])
	}
	j, err := http.DefaultClient.Do(r)
	if err != nil {
		u.t.Error(err)
		return 0, ""
	}
	defer j.Body.Close()
	b, err := io.ReadAll(j.Body)
	if err != nil {
		u.t.Error(err)
	}
	return j.StatusCode, string(b)
}

// ok memanggil rute yang harus berhasil dan mengurai jawabannya.
func (u *uji) ok(metode, jalur, kunci, isi string, status int, hasil any) {
	u.t.Helper()
	dapat, b := u.minta(metode, jalur, kunci, isi)
	if dapat != status {
		u.t.Fatalf("%s %s: status %d %s, mau %d", metode, jalur, dapat, b, status)
	}
	if err := json.Unmarshal([]byte(b), hasil); err != nil {
		u.t.Fatalf("%s %s: %v: %s", metode, jalur, err, b)
	}
}

func (u *uji) galat(metode, jalur, kunci, isi string, status int, kode string) string {
	u.t.Helper()
	dapat, b := u.minta(metode, jalur, kunci, isi)
	var g struct{ Kode, Pesan string }
	if err := json.Unmarshal([]byte(b), &g); err != nil || dapat != status || g.Kode != kode || g.Pesan == "" {
		u.t.Errorf("%s %s %.60q: %d %s, mau %d %q", metode, jalur, isi, dapat, b, status, kode)
	}
	return b
}

type aliran struct {
	t *testing.T
	j *http.Response
	b *bufio.Reader
}

func (u *uji) sambung() *aliran {
	u.t.Helper()
	ctx, batal := context.WithTimeout(context.Background(), 5*time.Second)
	u.t.Cleanup(batal)
	r, _ := http.NewRequestWithContext(ctx, "GET", u.s.URL+u.toko("/langsung"), nil)
	j, err := http.DefaultClient.Do(r)
	if err != nil {
		u.t.Fatal(err)
	}
	u.t.Cleanup(func() { j.Body.Close() })
	if j.StatusCode != http.StatusOK {
		u.t.Fatalf("langsung: status %d", j.StatusCode)
	}
	return &aliran{u.t, j, bufio.NewReader(j.Body)}
}

func (a *aliran) baris() string {
	a.t.Helper()
	s, err := a.b.ReadString('\n')
	if err != nil {
		a.t.Fatalf("aliran: %v", err)
	}
	return strings.TrimSuffix(s, "\n")
}

// kejadian membaca keadaan berikutnya.
func (a *aliran) kejadian() antrean.Keadaan {
	a.t.Helper()
	for {
		if isi, ada := strings.CutPrefix(a.baris(), "data: "); ada {
			var k antrean.Keadaan
			if err := json.Unmarshal([]byte(isi), &k); err != nil {
				a.t.Fatal(err)
			}
			return k
		}
	}
}

// habis memastikan server menutup aliran tanpa kiriman lain.
func (a *aliran) habis() {
	a.t.Helper()
	sisa, err := io.ReadAll(a.b)
	if err != nil {
		a.t.Fatalf("aliran tidak ditutup: %v", err)
	}
	if strings.Contains(string(sisa), "data: ") {
		a.t.Errorf("kiriman tak terduga: %s", sisa)
	}
}

func diKursi(k antrean.Keadaan, kursi int) int {
	if n := k.Kursi[kursi-1].Nomor; n != nil {
		return *n
	}
	return 0
}

func TestAlur(t *testing.T) {
	u := siapkan(t)
	var baru struct {
		Kunci   string
		Keadaan antrean.Keadaan
	}
	u.ok("POST", "/api/toko", "", "", 201, &baru)
	u.kunci, u.kode = baru.Kunci, baru.Keadaan.Kode
	a := u.sambung()
	for k, mau := range map[string]string{
		"Content-Type":      "text/event-stream",
		"Cache-Control":     "no-cache, no-transform",
		"X-Accel-Buffering": "no",
	} {
		if dapat := a.j.Header.Get(k); dapat != mau {
			t.Errorf("%s %q, mau %q", k, dapat, mau)
		}
	}
	if s := a.baris(); s != "retry: 2000" {
		t.Errorf("baris pertama %q", s)
	}
	awal := a.kejadian()
	if awal.Versi != baru.Keadaan.Versi {
		t.Fatalf("versi awal %d", awal.Versi)
	}
	var k antrean.Keadaan
	u.ok("POST", u.toko("/kursi/2/panggil"), u.kunci, "", 200, &k)
	k = a.kejadian()
	if k.Versi != awal.Versi+1 || diKursi(k, 2) != 12 {
		t.Errorf("versi %d, kursi 2 = %d", k.Versi, diKursi(k, 2))
	}
}

func TestSemuaRute(t *testing.T) {
	u := siapkan(t)
	a := u.sambung()
	versi := a.kejadian().Versi
	// siar memastikan perubahan juga sampai ke layar.
	siar := func(k antrean.Keadaan) {
		t.Helper()
		versi++
		if got := a.kejadian(); k.Versi != versi || got.Versi != versi {
			t.Fatalf("jawaban versi %d, siaran %d, mau %d", k.Versi, got.Versi, versi)
		}
	}
	var ambil struct {
		Nomor   int
		Keadaan antrean.Keadaan
	}
	u.ok("POST", u.toko("/nomor"), hpUji, `{"nama":"Budi"}`, 200, &ambil)
	siar(ambil.Keadaan)
	if ambil.Nomor != 15 {
		t.Fatalf("nomor %d", ambil.Nomor)
	}
	var nama map[string]string
	u.ok("GET", u.toko("/nama"), u.kunci, "", 200, &nama)
	if nama["15"] != "Budi" {
		t.Errorf("nama = %v", nama)
	}
	var k antrean.Keadaan
	u.ok("POST", u.toko("/nomor/15/batal"), hpUji, "", 200, &k)
	siar(k)
	u.ok("POST", u.toko("/nomor/11/lewati"), u.kunci, "", 200, &k)
	siar(k)
	u.ok("POST", u.toko("/kursi/1/panggil"), u.kunci, `{"nomor":11}`, 200, &k)
	siar(k)
	if diKursi(k, 1) != 11 {
		t.Errorf("panggil ulang: kursi 1 = %d", diKursi(k, 1))
	}
	u.ok("POST", u.toko("/nomor/11/selesai"), u.kunci, "", 200, &k)
	siar(k)
	u.ok("PUT", u.toko("/kursi/3"), u.kunci, `{"buka":true}`, 200, &k)
	siar(k)
	if !k.Kursi[2].Buka {
		t.Error("kursi 3 tidak terbuka")
	}
	u.ok("POST", u.toko("/kursi/3/panggil"), u.kunci, `{}`, 200, &k)
	siar(k)
	u.ok("GET", u.toko(""), "", "", 200, &k)
	if k.Versi != versi {
		t.Errorf("GET versi %d, mau %d", k.Versi, versi)
	}
}

// Perubahan terjadi setelah potret Lihat diambil tetapi sebelum layar menerimanya.
func TestTanpaCelah(t *testing.T) {
	u := siapkan(t)
	ubah := func() {
		if status, b := u.minta("POST", u.toko("/kursi/2/panggil"), u.kunci, ""); status != 200 {
			t.Errorf("panggil: %d %s", status, b)
		}
	}
	u.saatJam.Store(&ubah)
	a := u.sambung()
	awal := a.kejadian()
	if diKursi(awal, 2) != 0 {
		t.Fatalf("potret awal sudah berubah, tes tidak menguji celah")
	}
	if k := a.kejadian(); k.Versi != awal.Versi+1 || diKursi(k, 2) != 12 {
		t.Errorf("versi %d, kursi 2 = %d", k.Versi, diKursi(k, 2))
	}
}

func TestLangsungDetak(t *testing.T) {
	if jedaDetak != 25*time.Second {
		t.Fatalf("jeda %v, mau 25s", jedaDetak)
	}
	jedaDetak = 10 * time.Millisecond
	t.Cleanup(func() { jedaDetak = 25 * time.Second })
	u := siapkan(t)
	a := u.sambung()
	a.kejadian()
	for detak := 0; detak < 3; {
		if a.baris() == ": " {
			detak++
		}
	}
	close(u.berhenti) // server dimatikan
	a.habis()
}

func TestLangsungBerakhir(t *testing.T) {
	u := siapkan(t)
	u.jam.maju(24*time.Hour - 300*time.Millisecond)
	mulai := time.Now()
	a := u.sambung()
	a.kejadian()
	a.habis() // ditutup pada waktu Berakhir
	if d := time.Since(mulai); d < 250*time.Millisecond {
		t.Errorf("ditutup terlalu cepat: %v", d)
	}
	u.jam.maju(time.Second)
	u.galat("GET", u.toko("/langsung"), "", "", 410, "berakhir")
}

func TestGalat(t *testing.T) {
	u := siapkan(t)
	panggil := u.toko("/kursi/2/panggil")
	for _, jalur := range []string{"/api/toko/zzzzzzzz", "/api/toko/zzzzzzzz/langsung", "/api/toko/ABCD1234", "/api/toko/abc", "/api/toko/abcd-123/langsung"} {
		u.galat("GET", jalur, "", "", 404, "tidak_ada")
	}
	u.galat("POST", panggil, "kunci-salah", "", 401, "kunci")
	u.galat("GET", u.toko("/nama"), "kunci-salah", "", 401, "kunci")

	for _, jalur := range []string{"/nomor/0/selesai", "/nomor/-1/lewati", "/nomor/2147483648/selesai", "/nomor/x/batal", "/kursi/0/panggil", "/kursi/x/panggil"} {
		u.galat("POST", u.toko(jalur), u.kunci, "", 400, "isi")
	}
	u.galat("PUT", u.toko("/kursi/0"), u.kunci, `{"buka":true}`, 400, "isi")
	besar := `{"nama":"` + strings.Repeat("a", 4096) + `"}`
	for _, isi := range []string{"", "{", `{"nama":5}`, `[]`, `{"nama":"a"}x`, besar} {
		u.galat("POST", u.toko("/nomor"), hpUji, isi, 400, "isi")
	}
	for _, isi := range []string{"{", `{"nomor":"11"}`, `{"nomor":0}`, `{"nomor":2147483648}`, besar} {
		u.galat("POST", panggil, u.kunci, isi, 400, "isi")
	}
	for _, isi := range []string{"", "{}", `{"buka":"ya"}`} {
		u.galat("PUT", u.toko("/kursi/3"), u.kunci, isi, 400, "isi")
	}

	u.galat("POST", u.toko("/kursi/1/panggil"), u.kunci, "", 409, "kursi")
	u.galat("POST", u.toko("/nomor/12/selesai"), u.kunci, "", 409, "status")
	for range 3 {
		var k antrean.Keadaan
		u.ok("POST", panggil, u.kunci, "", 200, &k)
		u.ok("POST", u.toko("/nomor/"+strconv.Itoa(diKursi(k, 2))+"/selesai"), u.kunci, "", 200, &k)
	}
	u.galat("POST", panggil, u.kunci, "", 409, "kosong")
	for i := range 96 {
		if _, _, err := u.g.Ambil(context.Background(), u.kode, "hp-pengisi-antrean-"+strconv.Itoa(i), ""); err != nil {
			t.Fatal(err)
		}
	}
	u.galat("POST", u.toko("/nomor"), hpUji, `{"nama":""}`, 409, "penuh")

	for range 20 {
		_, keluar, err := u.siaran.Ikut(u.kode)
		if err != nil {
			t.Fatal(err)
		}
		defer keluar()
	}
	u.galat("GET", u.toko("/langsung"), "", "", 429, "batas")

	u.jam.maju(24 * time.Hour)
	u.galat("GET", u.toko(""), "", "", 410, "berakhir")
}

func TestGalatServer(t *testing.T) {
	u := siapkan(t)
	ganti := func(sql string) {
		if _, err := u.pool.Exec(context.Background(), sql); err != nil {
			t.Fatal(err)
		}
	}
	ganti("alter table nomor rename to nomor_hilang")
	t.Cleanup(func() { ganti("alter table nomor_hilang rename to nomor") })
	var catatan bytes.Buffer
	log.SetOutput(&catatan)
	defer log.SetOutput(os.Stderr)

	b := u.galat("POST", u.toko("/nomor"), hpUji, `{"nama":"Rahasia"}`, 500, "server")
	for _, bocor := range []string{"SQLSTATE", "relation", "nomor_hilang", "42P01"} {
		if strings.Contains(b, bocor) {
			t.Errorf("jawaban 500 memuat %q: %s", bocor, b)
		}
	}
	s := catatan.String()
	if !strings.Contains(s, "42P01") || !strings.Contains(s, "POST /api/toko/{kode}/nomor") {
		t.Errorf("log tanpa rincian atau rute: %s", s)
	}
	if strings.Contains(s, hpUji) || strings.Contains(s, "Rahasia") {
		t.Errorf("log memuat kunci atau nama: %s", s)
	}
}

// Kunci yang tidak layak ditolak tanpa menyentuh database.
func TestKunciTanpaDatabase(t *testing.T) {
	s := httptest.NewServer(Baru(Pilihan{Gudang: func(context.Context) (*antrean.Gudang, error) {
		t.Error("database disentuh")
		return nil, context.Canceled
	}}))
	defer s.Close()
	u := &uji{t: t, s: s, kode: "abcd1234"}
	for _, r := range []struct{ metode, jalur string }{
		{"GET", "/nama"}, {"POST", "/nomor"}, {"POST", "/nomor/1/batal"}, {"POST", "/nomor/1/selesai"},
		{"POST", "/nomor/1/lewati"}, {"POST", "/kursi/1/panggil"}, {"PUT", "/kursi/1"},
	} {
		u.galat(r.metode, u.toko(r.jalur), "", "", 401, "kunci")
		for _, kepala := range []string{"Bearer ", "Basic abcdefghijklmnop", "abcdefghijklmnop"} {
			if status, b := u.minta(r.metode, u.toko(r.jalur), "", "", "Authorization", kepala); status != 401 {
				t.Errorf("%s %q: %d %s", r.jalur, kepala, status, b)
			}
		}
	}
	for _, kunci := range []string{strings.Repeat("a", 15), strings.Repeat("a", 129), strings.Repeat("é", 16), "abcdefgh\tijklmnop"} {
		u.galat("POST", u.toko("/nomor"), kunci, `{"nama":""}`, 401, "kunci")
		u.galat("POST", u.toko("/nomor/1/batal"), kunci, "", 401, "kunci")
	}
}

func TestDatabaseTidakSiap(t *testing.T) {
	for nama, p := range map[string]Pilihan{
		"kosong": {},
		"mati":   {Gudang: func(context.Context) (*antrean.Gudang, error) { return nil, context.DeadlineExceeded }},
	} {
		p.AsalDiizinkan = []string{asalUji}
		s := httptest.NewServer(Baru(p))
		u := &uji{t: t, s: s, kode: "abcd1234"}
		if status, b := u.minta("GET", "/sehat", "", ""); status != 200 || b != "ok" {
			t.Errorf("%s: /sehat %d %q", nama, status, b)
		}
		u.galat("POST", "/api/toko", "", "", 503, "server")
		u.galat("GET", u.toko("/langsung"), "", "", 503, "server")
		s.Close()
	}
}

func TestBatasIP(t *testing.T) {
	u := siapkan(t)
	buat := func(ip string, mau int) {
		t.Helper()
		status, b := u.minta("POST", "/api/toko", "", "", "X-Real-IP", ip)
		if status != mau {
			t.Fatalf("%s: status %d %s, mau %d", ip, status, b, mau)
		}
		if mau == 429 && !strings.Contains(b, `"kode":"batas"`) {
			t.Errorf("isi 429: %s", b)
		}
	}
	buat("203.0.113.1", 201)
	u.jam.maju(30 * time.Minute)
	for range 9 {
		buat("203.0.113.1", 201)
	}
	buat("203.0.113.1", 429)
	buat("203.0.113.2", 201)
	u.jam.maju(30*time.Minute - time.Second)
	buat("203.0.113.1", 429)
	u.jam.maju(time.Second) // yang pertama keluar dari jendela
	buat("203.0.113.1", 201)
	buat("203.0.113.1", 429)
	u.jam.maju(time.Hour)
	buat("203.0.113.1", 201)
}

func TestBatasIPMemori(t *testing.T) {
	jam := &jamUji{kini: time.Now()}
	b := baruBatas(jam.sekarang)
	for i := range 100 {
		b.boleh(strconv.Itoa(i))
	}
	jam.maju(time.Hour)
	b.boleh("baru")
	if len(b.catatan) != 1 {
		t.Errorf("catatan tersisa %d, mau 1", len(b.catatan))
	}
}

func TestAlamatIP(t *testing.T) {
	for _, k := range []struct{ kepala, mau string }{
		{"203.0.113.7", "203.0.113.7"},
		{"2001:db8::1", "2001:db8::1"},
		{"", "192.0.2.1"},
		{"bukan-ip", "192.0.2.1"},
	} {
		r := httptest.NewRequest("POST", "/api/toko", nil) // RemoteAddr 192.0.2.1:1234
		if k.kepala != "" {
			r.Header.Set("X-Real-IP", k.kepala)
		}
		r.Header.Set("X-Forwarded-For", "198.51.100.9")
		if dapat := alamatIP(r); dapat != k.mau {
			t.Errorf("X-Real-IP %q: %q, mau %q", k.kepala, dapat, k.mau)
		}
	}
}

// saatCommit menjalankan f tepat sebelum commit dikirim ke database.
type saatCommit struct{ f func() }

func (s *saatCommit) TraceQueryStart(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryStartData) context.Context {
	if d.SQL == "commit" && s.f != nil {
		s.f()
	}
	return ctx
}

func (s *saatCommit) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

// Pengunjung yang pergi saat commit tidak boleh membuat layar tertinggal.
func TestPutusSaatCommit(t *testing.T) {
	u := siapkan(t)
	konfig, err := pgxpool.ParseConfig(alamatUji)
	if err != nil {
		t.Fatal(err)
	}
	pelacak := &saatCommit{}
	konfig.ConnConfig.Tracer = pelacak
	pool, err := pgxpool.NewWithConfig(context.Background(), konfig)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	g, err := antrean.BaruGudang(context.Background(), pool, u.jam.sekarang)
	if err != nil {
		t.Fatal(err)
	}
	h := Baru(Pilihan{
		Gudang: func(context.Context) (*antrean.Gudang, error) { return g, nil },
		Siaran: u.siaran,
	})
	layar, keluar, err := u.siaran.Ikut(u.kode)
	if err != nil {
		t.Fatal(err)
	}
	defer keluar()

	for i, p := range []struct{ jalur, kunci, isi string }{
		{"/kursi/2/panggil", u.kunci, ""},
		{"/nomor", hpUji, `{"nama":""}`},
	} {
		ctx, putus := context.WithCancel(context.Background())
		defer putus()
		pelacak.f = putus
		r := httptest.NewRequestWithContext(ctx, "POST", u.toko(p.jalur), strings.NewReader(p.isi))
		r.Header.Set("Authorization", "Bearer "+p.kunci)
		h.ServeHTTP(httptest.NewRecorder(), r)
		pelacak.f = nil
		if ctx.Err() == nil {
			t.Fatalf("%s: commit tidak terlacak", p.jalur)
		}
		select {
		case k := <-layar:
			if mau := int64(i + 2); k.Versi != mau {
				t.Errorf("%s: versi %d, mau %d", p.jalur, k.Versi, mau)
			}
		default:
			t.Errorf("%s: perubahan tidak disiarkan", p.jalur)
		}
	}
}

// Database yang macet tidak boleh menahan permintaan tanpa batas.
func TestDatabaseMacet(t *testing.T) {
	lama := batasDB
	batasDB = 200 * time.Millisecond
	t.Cleanup(func() { batasDB = lama })
	u := siapkan(t)
	ctx := context.Background()
	tx, err := u.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	// Semua baca dan ubah menunggu kunci ini.
	if _, err := tx.Exec(ctx, "lock table toko in access exclusive mode"); err != nil {
		t.Fatal(err)
	}
	var catatan bytes.Buffer
	log.SetOutput(&catatan)
	defer log.SetOutput(os.Stderr)
	for _, p := range []struct{ metode, jalur string }{
		{"GET", ""}, {"GET", "/langsung"}, {"GET", "/nama"}, {"POST", "/kursi/2/panggil"},
	} {
		u.galat(p.metode, u.toko(p.jalur), u.kunci, "", 500, "server")
	}
}
