// Package web berisi API HTTP Antre.
package web

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/Ravelino-R/Antre/server/internal/antrean"
	"github.com/Ravelino-R/Antre/server/internal/siaran"
)

const (
	maksLayar = 20
	maksIsi   = 4 << 10
)

// Pilihan mengatur penangan yang dibuat Baru.
type Pilihan struct {
	AsalDiizinkan []string        // asal browser yang boleh memanggil API
	Berhenti      <-chan struct{} // ditutup saat server dimatikan, untuk mengakhiri SSE
	// Gudang dipanggil tiap permintaan API, jadi database bisa disambung belakangan.
	// nil berarti tanpa database: semua /api/ dijawab 503.
	Gudang func(context.Context) (*antrean.Gudang, error)
	Siaran *siaran.Siaran   // nil: dibuat dengan batas 20 layar
	Jam    func() time.Time // untuk batas per IP; nil: time.Now
}

type layanan struct {
	gudang   func(context.Context) (*antrean.Gudang, error)
	siaran   *siaran.Siaran
	batas    *batasIP
	berhenti <-chan struct{}
}

// batasDB adalah waktu paling lama database dipakai satu permintaan. Bisa diperpendek oleh tes.
var batasDB = 10 * time.Second

var (
	errIsi   = errors.New("isi permintaan salah")
	errBatas = errors.New("terlalu banyak demo baru")
	errSiap  = errors.New("database belum siap")
)

// Baru membuat penangan HTTP dengan semua rute.
func Baru(p Pilihan) http.Handler {
	rute := http.NewServeMux()
	rute.HandleFunc("GET /sehat", func(w http.ResponseWriter, _ *http.Request) {
		io.WriteString(w, "ok")
	})
	if p.Gudang == nil {
		rute.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
			galat(w, r, errSiap)
		})
		return cors(p.AsalDiizinkan, rute)
	}
	if p.Siaran == nil {
		p.Siaran = siaran.Baru(maksLayar)
	}
	if p.Jam == nil {
		p.Jam = time.Now
	}
	l := &layanan{gudang: p.Gudang, siaran: p.Siaran, batas: baruBatas(p.Jam), berhenti: p.Berhenti}

	rute.HandleFunc("POST /api/toko", l.jawab(http.StatusCreated, l.buatToko))
	rute.HandleFunc("GET /api/toko/{kode}", l.jawab(http.StatusOK, l.lihat))
	rute.HandleFunc("GET /api/toko/{kode}/langsung", l.langsung)
	rute.HandleFunc("GET /api/toko/{kode}/nama", l.jawab(http.StatusOK, l.nama))
	rute.HandleFunc("POST /api/toko/{kode}/nomor", l.jawab(http.StatusOK, l.ambil))
	rute.HandleFunc("POST /api/toko/{kode}/nomor/{n}/batal", l.jawab(http.StatusOK, l.batal))
	rute.HandleFunc("POST /api/toko/{kode}/nomor/{n}/selesai", l.jawab(http.StatusOK, l.tutup((*antrean.Gudang).Selesai)))
	rute.HandleFunc("POST /api/toko/{kode}/nomor/{n}/lewati", l.jawab(http.StatusOK, l.tutup((*antrean.Gudang).Lewati)))
	rute.HandleFunc("POST /api/toko/{kode}/kursi/{k}/panggil", l.jawab(http.StatusOK, l.panggil))
	rute.HandleFunc("PUT /api/toko/{kode}/kursi/{k}", l.jawab(http.StatusOK, l.aturKursi))
	return cors(p.AsalDiizinkan, rute)
}

// tugas adalah bagian permintaan yang memakai database, setelah isinya diperiksa.
type tugas func(context.Context, *antrean.Gudang) (any, error)

// jawab memeriksa permintaan, baru menyentuh database, lalu menulis JSON.
func (l *layanan) jawab(status int, periksa func(http.ResponseWriter, *http.Request) (tugas, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		f, err := periksa(w, r)
		if err != nil {
			galat(w, r, err)
			return
		}
		g, err := l.siap(r)
		if err != nil {
			galat(w, r, err)
			return
		}
		ctx, batal := konteksDB(r)
		defer batal()
		hasil, err := f(ctx, g)
		if err != nil {
			galat(w, r, err)
			return
		}
		tulis(w, status, hasil)
	}
}

// konteksDB memberi batas waktu di sisi server untuk pemakaian database. Selain
// GET, batal dari pengunjung diabaikan: kalau pengunjung pergi saat commit,
// perubahan bisa tersimpan tanpa pernah disiarkan.
func konteksDB(r *http.Request) (context.Context, context.CancelFunc) {
	ctx := r.Context()
	if r.Method != http.MethodGet {
		ctx = context.WithoutCancel(ctx)
	}
	return context.WithTimeout(ctx, batasDB)
}

func (l *layanan) siap(r *http.Request) (*antrean.Gudang, error) {
	g, err := l.gudang(r.Context())
	if err != nil {
		log.Printf("%s: database belum siap: %v", r.Pattern, err)
		return nil, errSiap
	}
	return g, nil
}

// siarkan mengirim keadaan hasil perubahan yang berhasil ke semua layar.
func (l *layanan) siarkan(k antrean.Keadaan, err error) (any, error) {
	if err != nil {
		return nil, err
	}
	l.siaran.Kirim(k)
	return k, nil
}

func (l *layanan) buatToko(_ http.ResponseWriter, r *http.Request) (tugas, error) {
	ip := alamatIP(r)
	return func(ctx context.Context, g *antrean.Gudang) (any, error) {
		if !l.batas.boleh(ip) {
			return nil, errBatas
		}
		kunci, k, err := g.BuatToko(ctx)
		if err != nil {
			return nil, err
		}
		return struct {
			Kunci   string          `json:"kunci"`
			Keadaan antrean.Keadaan `json:"keadaan"`
		}{kunci, k}, nil
	}, nil
}

func (l *layanan) lihat(_ http.ResponseWriter, r *http.Request) (tugas, error) {
	kode, err := kodeToko(r)
	return func(ctx context.Context, g *antrean.Gudang) (any, error) {
		return g.Lihat(ctx, kode)
	}, err
}

func (l *layanan) nama(_ http.ResponseWriter, r *http.Request) (tugas, error) {
	kode, kunci, err := kodeKunci(r)
	return func(ctx context.Context, g *antrean.Gudang) (any, error) {
		return g.Nama(ctx, kode, kunci)
	}, err
}

func (l *layanan) ambil(w http.ResponseWriter, r *http.Request) (tugas, error) {
	kode, kunci, err := kodeKunciHP(r)
	if err != nil {
		return nil, err
	}
	var isi struct {
		Nama string `json:"nama"`
	}
	if err := bacaIsi(w, r, &isi, true); err != nil {
		return nil, err
	}
	return func(ctx context.Context, g *antrean.Gudang) (any, error) {
		nomor, k, err := g.Ambil(ctx, kode, kunci, isi.Nama)
		if err != nil {
			return nil, err
		}
		l.siaran.Kirim(k)
		return struct {
			Nomor   int             `json:"nomor"`
			Keadaan antrean.Keadaan `json:"keadaan"`
		}{nomor, k}, nil
	}, nil
}

func (l *layanan) batal(_ http.ResponseWriter, r *http.Request) (tugas, error) {
	kode, nomor, err := kodeAngka(r, "n")
	if err != nil {
		return nil, err
	}
	kunci, err := kunciHP(r)
	return func(ctx context.Context, g *antrean.Gudang) (any, error) {
		return l.siarkan(g.Batal(ctx, kode, kunci, nomor))
	}, err
}

// tutup melayani selesai dan lewati, yang bentuknya sama.
func (l *layanan) tutup(aksi func(*antrean.Gudang, context.Context, string, string, int) (antrean.Keadaan, error)) func(http.ResponseWriter, *http.Request) (tugas, error) {
	return func(_ http.ResponseWriter, r *http.Request) (tugas, error) {
		kode, nomor, err := kodeAngka(r, "n")
		if err != nil {
			return nil, err
		}
		kunci, err := bearer(r)
		return func(ctx context.Context, g *antrean.Gudang) (any, error) {
			return l.siarkan(aksi(g, ctx, kode, kunci, nomor))
		}, err
	}
}

func (l *layanan) panggil(w http.ResponseWriter, r *http.Request) (tugas, error) {
	kode, kursi, err := kodeAngka(r, "k")
	if err != nil {
		return nil, err
	}
	kunci, err := bearer(r)
	if err != nil {
		return nil, err
	}
	var isi struct {
		Nomor *int32 `json:"nomor"` // diisi untuk panggil ulang
	}
	if err := bacaIsi(w, r, &isi, false); err != nil {
		return nil, err
	}
	if isi.Nomor != nil && *isi.Nomor < 1 {
		return nil, errIsi
	}
	return func(ctx context.Context, g *antrean.Gudang) (any, error) {
		if isi.Nomor != nil {
			return l.siarkan(g.PanggilUlang(ctx, kode, kunci, kursi, int(*isi.Nomor)))
		}
		return l.siarkan(g.Panggil(ctx, kode, kunci, kursi))
	}, nil
}

func (l *layanan) aturKursi(w http.ResponseWriter, r *http.Request) (tugas, error) {
	kode, kursi, err := kodeAngka(r, "k")
	if err != nil {
		return nil, err
	}
	kunci, err := bearer(r)
	if err != nil {
		return nil, err
	}
	var isi struct {
		Buka *bool `json:"buka"`
	}
	if err := bacaIsi(w, r, &isi, true); err != nil {
		return nil, err
	}
	if isi.Buka == nil {
		return nil, errIsi
	}
	return func(ctx context.Context, g *antrean.Gudang) (any, error) {
		return l.siarkan(g.AturKursi(ctx, kode, kunci, kursi, *isi.Buka))
	}, nil
}

var polaKode = regexp.MustCompile(`^[a-z0-9]{8}$`)

func kodeToko(r *http.Request) (string, error) {
	kode := r.PathValue("kode")
	if !polaKode.MatchString(kode) {
		return "", antrean.ErrTidakAda
	}
	return kode, nil
}

// kodeAngka membaca kode dan satu angka positif dari alamat.
func kodeAngka(r *http.Request, nama string) (string, int, error) {
	kode, err := kodeToko(r)
	if err != nil {
		return "", 0, err
	}
	n, err := strconv.ParseInt(r.PathValue(nama), 10, 32)
	if err != nil || n < 1 {
		return "", 0, errIsi
	}
	return kode, int(n), nil
}

func bearer(r *http.Request) (string, error) {
	kunci, ada := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ada || kunci == "" {
		return "", antrean.ErrKunci
	}
	return kunci, nil
}

// kunciHP menolak kunci pendek, yang bisa membuat banyak HP berbagi satu nomor.
func kunciHP(r *http.Request) (string, error) {
	kunci, err := bearer(r)
	if err != nil {
		return "", err
	}
	bukanCetak := func(c rune) bool { return c < ' ' || c > '~' }
	if len(kunci) < 16 || len(kunci) > 128 || strings.ContainsFunc(kunci, bukanCetak) {
		return "", antrean.ErrKunci
	}
	return kunci, nil
}

func kodeKunci(r *http.Request) (kode, kunci string, err error) {
	if kode, err = kodeToko(r); err == nil {
		kunci, err = bearer(r)
	}
	return kode, kunci, err
}

func kodeKunciHP(r *http.Request) (kode, kunci string, err error) {
	if kode, err = kodeToko(r); err == nil {
		kunci, err = kunciHP(r)
	}
	return kode, kunci, err
}

// bacaIsi mengurai isi JSON paling banyak 4 KB. Isi kosong hanya boleh kalau tidak wajib.
func bacaIsi(w http.ResponseWriter, r *http.Request, v any, wajib bool) error {
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maksIsi))
	if err != nil {
		return errIsi
	}
	if len(b) == 0 && !wajib {
		return nil
	}
	if err := json.Unmarshal(b, v); err != nil {
		return errIsi
	}
	return nil
}

var daftarGalat = []struct {
	err    error
	status int
	kode   string
	pesan  string
}{
	{antrean.ErrTidakAda, http.StatusNotFound, "tidak_ada", "Barbershop tidak ditemukan."},
	{antrean.ErrBerakhir, http.StatusGone, "berakhir", "Demo ini sudah berakhir."},
	{antrean.ErrKunci, http.StatusUnauthorized, "kunci", "Kunci tidak cocok."},
	{antrean.ErrPenuh, http.StatusConflict, "penuh", "Antrean sudah penuh."},
	{antrean.ErrKosong, http.StatusConflict, "kosong", "Belum ada yang menunggu."},
	{antrean.ErrKursi, http.StatusConflict, "kursi", "Kursi itu tidak bisa dipakai sekarang."},
	{antrean.ErrStatus, http.StatusConflict, "status", "Status nomor itu sudah berubah."},
	{errBatas, http.StatusTooManyRequests, "batas", "Terlalu banyak demo baru. Coba lagi nanti."},
	{siaran.ErrPenuh, http.StatusTooManyRequests, "batas", "Terlalu banyak layar tersambung."},
	{errIsi, http.StatusBadRequest, "isi", "Permintaan tidak bisa dibaca."},
	{errSiap, http.StatusServiceUnavailable, "server", "Server belum siap. Coba lagi sebentar."},
}

// galat menulis {kode, pesan}. Galat tak dikenal hanya dirinci di log, tanpa
// kunci atau nama.
func galat(w http.ResponseWriter, r *http.Request, err error) {
	status, kode, pesan := http.StatusInternalServerError, "server", "Ada gangguan di server."
	for _, g := range daftarGalat {
		if errors.Is(err, g.err) {
			status, kode, pesan = g.status, g.kode, g.pesan
			break
		}
	}
	if status == http.StatusInternalServerError {
		log.Printf("%s: %v", r.Pattern, err)
	}
	tulis(w, status, map[string]string{"kode": kode, "pesan": pesan})
}

func tulis(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v) // gagal hanya kalau klien sudah pergi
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
