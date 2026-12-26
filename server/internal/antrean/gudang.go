package antrean

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	_ "embed"
	"encoding/base64"
	"errors"
	"fmt"
	"math/big"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed skema.sql
var skema string

const (
	jumlahKursi = 4
	maksNomor   = 100
	maksNama    = 30
	umurToko    = 24 * time.Hour
)

var (
	ErrTidakAda = errors.New("barbershop tidak ditemukan")
	ErrBerakhir = errors.New("demo ini sudah berakhir")
	ErrKunci    = errors.New("kunci salah")
	ErrPenuh    = errors.New("antrean penuh")
	ErrKosong   = errors.New("tidak ada yang menunggu")
	ErrKursi    = errors.New("kursi tidak bisa dipakai")
	ErrStatus   = errors.New("status nomor tidak cocok")
)

type Kursi struct {
	Kursi int  `json:"kursi"`
	Buka  bool `json:"buka"`
	Nomor *int `json:"nomor"`
}

type Tunggu struct {
	Nomor   int       `json:"nomor"`
	Giliran time.Time `json:"giliran"`
}

// Keadaan adalah isi antrean yang boleh dilihat semua orang: tanpa nama.
type Keadaan struct {
	Kode     string    `json:"kode"`
	Versi    int64     `json:"versi"`
	Sekarang time.Time `json:"sekarang"`
	Berakhir time.Time `json:"berakhir"`
	Kursi    []Kursi   `json:"kursi"`
	Menunggu []Tunggu  `json:"menunggu"`
	Dilewati []int     `json:"dilewati"`
}

// Gudang menyimpan antrean di PostgreSQL.
type Gudang struct {
	pool *pgxpool.Pool
	jam  func() time.Time
}

// toko adalah satu baris tabel toko.
type toko struct {
	kode          string
	kunciHash     []byte
	kursiBuka     []int
	nomorTerakhir int
	versi         int64
	dibuat        time.Time
}

// BaruGudang menjalankan skema dan menghapus demo lama.
func BaruGudang(ctx context.Context, pool *pgxpool.Pool, jam func() time.Time) (*Gudang, error) {
	g := &Gudang{pool: pool, jam: jam}
	// Kunci penasihat: dua server bisa menyala bersamaan saat deploy.
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtext('antre-skema'))`); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, skema)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("menjalankan skema: %w", err)
	}
	if err := g.hapusLama(ctx); err != nil {
		return nil, err
	}
	return g, nil
}

// sekarang memakai ketelitian yang sama dengan timestamptz.
func (g *Gudang) sekarang() time.Time {
	return g.jam().UTC().Truncate(time.Microsecond)
}

func (g *Gudang) hapusLama(ctx context.Context) error {
	if _, err := g.pool.Exec(ctx, `delete from toko where dibuat <= $1`, g.sekarang().Add(-umurToko)); err != nil {
		return fmt.Errorf("menghapus demo lama: %w", err)
	}
	return nil
}

// BuatToko membuat barbershop contoh dan juga menghapus demo lama.
func (g *Gudang) BuatToko(ctx context.Context) (string, Keadaan, error) {
	if err := g.hapusLama(ctx); err != nil {
		return "", Keadaan{}, err
	}
	kode, err := kodeAcak()
	if err != nil {
		return "", Keadaan{}, err
	}
	kunci := kunciAcak()
	kini := g.sekarang()

	var k Keadaan
	err = pgx.BeginFunc(ctx, g.pool, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx,
			`insert into toko (kode, kunci_hash, kursi_buka, nomor_terakhir, versi, dibuat) values ($1, $2, '{1,2}', 14, 1, $3)`,
			kode, hashKunci(kunci), kini)
		if err != nil {
			return err
		}
		// Kunci isi awal acak dan dibuang, jadi tidak ada HP yang bisa membatalkannya.
		_, err = tx.Exec(ctx,
			`insert into nomor (kode, nomor, kunci_hash, nama, status, kursi, dipanggil) values
				($1, 11, $2, 'Bang Jago', 'dipanggil', 1, $6),
				($1, 12, $3, 'Si Kribo', 'menunggu', null, null),
				($1, 13, $4, 'Mas Poni', 'menunggu', null, null),
				($1, 14, $5, 'Om Klimis', 'menunggu', null, null)`,
			kode, hashKunci(kunciAcak()), hashKunci(kunciAcak()), hashKunci(kunciAcak()), hashKunci(kunciAcak()), kini)
		if err != nil {
			return err
		}
		t, err := bacaToko(ctx, tx, kode, "")
		if err != nil {
			return err
		}
		k, err = baca(ctx, tx, t, kini)
		return err
	})
	if err != nil {
		return "", Keadaan{}, fmt.Errorf("membuat toko: %w", err)
	}
	return kunci, k, nil
}

// Lihat membaca keadaan dari satu potret database.
func (g *Gudang) Lihat(ctx context.Context, kode string) (Keadaan, error) {
	var k Keadaan
	err := g.potret(ctx, kode, func(tx pgx.Tx, t toko) (err error) {
		k, err = baca(ctx, tx, t, g.sekarang())
		return err
	})
	if err != nil {
		return Keadaan{}, err
	}
	return k, nil
}

// Nama mengembalikan nama panggilan per nomor, hanya untuk tukang cukur.
func (g *Gudang) Nama(ctx context.Context, kode, kunci string) (map[int]string, error) {
	hasil := map[int]string{}
	err := g.potret(ctx, kode, func(tx pgx.Tx, t toko) error {
		if err := cocok(kunci, t.kunciHash); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `select nomor, nama from nomor where kode = $1 and nama <> ''`, kode)
		if err != nil {
			return fmt.Errorf("membaca nama: %w", err)
		}
		var nomor int
		var nama string
		_, err = pgx.ForEachRow(rows, []any{&nomor, &nama}, func() error {
			hasil[nomor] = nama
			return nil
		})
		if err != nil {
			return fmt.Errorf("membaca nama: %w", err)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return hasil, nil
}

// Ambil memberi nomor baru. Kunci HP yang sudah dikenal mendapat nomor yang sama.
func (g *Gudang) Ambil(ctx context.Context, kode, kunciHP, nama string) (int, Keadaan, error) {
	var nomor int
	hash := hashKunci(kunciHP)
	k, err := g.ubah(ctx, kode, func(tx pgx.Tx, t toko) (bool, error) {
		err := tx.QueryRow(ctx, `select nomor from nomor where kode = $1 and kunci_hash = $2`, kode, hash).Scan(&nomor)
		if err == nil {
			return false, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return false, fmt.Errorf("mencari nomor: %w", err)
		}
		var jumlah int
		if err := tx.QueryRow(ctx, `select count(*) from nomor where kode = $1`, kode).Scan(&jumlah); err != nil {
			return false, fmt.Errorf("menghitung nomor: %w", err)
		}
		if jumlah >= maksNomor {
			return false, ErrPenuh
		}
		nomor = t.nomorTerakhir + 1
		if _, err := tx.Exec(ctx, `update toko set nomor_terakhir = $2 where kode = $1`, kode, nomor); err != nil {
			return false, fmt.Errorf("menaikkan nomor terakhir: %w", err)
		}
		_, err = tx.Exec(ctx, `insert into nomor (kode, nomor, kunci_hash, nama, status) values ($1, $2, $3, $4, 'menunggu')`,
			kode, nomor, hash, rapikanNama(nama))
		if err != nil {
			return false, fmt.Errorf("menyimpan nomor: %w", err)
		}
		return true, nil
	})
	if err != nil {
		return 0, Keadaan{}, err
	}
	return nomor, k, nil
}

// Batal membatalkan nomor milik HP yang masih menunggu.
func (g *Gudang) Batal(ctx context.Context, kode, kunciHP string, nomor int) (Keadaan, error) {
	return g.ubah(ctx, kode, func(tx pgx.Tx, _ toko) (bool, error) {
		var hash []byte
		var status string
		err := tx.QueryRow(ctx, `select kunci_hash, status from nomor where kode = $1 and nomor = $2`, kode, nomor).Scan(&hash, &status)
		// Nomor yang tidak ada dijawab sama dengan kunci salah.
		if errors.Is(err, pgx.ErrNoRows) {
			return false, ErrKunci
		}
		if err != nil {
			return false, fmt.Errorf("membaca nomor: %w", err)
		}
		if err := cocok(kunciHP, hash); err != nil {
			return false, err
		}
		if status != "menunggu" {
			return false, ErrStatus
		}
		if _, err := tx.Exec(ctx, `update nomor set status = 'batal' where kode = $1 and nomor = $2`, kode, nomor); err != nil {
			return false, fmt.Errorf("membatalkan nomor: %w", err)
		}
		return true, nil
	})
}

// Panggil membawa nomor menunggu terkecil ke kursi yang kosong.
func (g *Gudang) Panggil(ctx context.Context, kode, kunci string, kursi int) (Keadaan, error) {
	return g.ubahTukang(ctx, kode, kunci, func(tx pgx.Tx, t toko) (bool, error) {
		if err := kursiKosong(ctx, tx, t, kursi); err != nil {
			return false, err
		}
		tag, err := tx.Exec(ctx,
			`update nomor set status = 'dipanggil', kursi = $2, dipanggil = $3
			where kode = $1 and nomor = (select min(nomor) from nomor where kode = $1 and status = 'menunggu')`,
			kode, kursi, g.sekarang())
		if err != nil {
			return false, fmt.Errorf("memanggil nomor: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return false, ErrKosong
		}
		return true, nil
	})
}

// PanggilUlang membawa nomor yang dilewati ke kursi yang kosong.
func (g *Gudang) PanggilUlang(ctx context.Context, kode, kunci string, kursi, nomor int) (Keadaan, error) {
	return g.ubahTukang(ctx, kode, kunci, func(tx pgx.Tx, t toko) (bool, error) {
		if err := kursiKosong(ctx, tx, t, kursi); err != nil {
			return false, err
		}
		return pindah(ctx, tx,
			`update nomor set status = 'dipanggil', kursi = $3, dipanggil = $4
			where kode = $1 and nomor = $2 and status = 'dilewati'`,
			kode, nomor, kursi, g.sekarang())
	})
}

// Selesai menutup layanan nomor yang sedang dipanggil.
func (g *Gudang) Selesai(ctx context.Context, kode, kunci string, nomor int) (Keadaan, error) {
	return g.ubahTukang(ctx, kode, kunci, func(tx pgx.Tx, _ toko) (bool, error) {
		return pindah(ctx, tx,
			`update nomor set status = 'selesai', selesai = $3
			where kode = $1 and nomor = $2 and status = 'dipanggil'`,
			kode, nomor, g.sekarang())
	})
}

// Lewati menyisihkan nomor yang dipanggil tetapi tidak datang.
func (g *Gudang) Lewati(ctx context.Context, kode, kunci string, nomor int) (Keadaan, error) {
	return g.ubahTukang(ctx, kode, kunci, func(tx pgx.Tx, _ toko) (bool, error) {
		return pindah(ctx, tx,
			`update nomor set status = 'dilewati', kursi = null, dipanggil = null
			where kode = $1 and nomor = $2 and status = 'dipanggil'`,
			kode, nomor)
	})
}

// AturKursi membuka atau menutup kursi. Keadaan yang sudah sama tidak dianggap perubahan.
func (g *Gudang) AturKursi(ctx context.Context, kode, kunci string, kursi int, buka bool) (Keadaan, error) {
	return g.ubahTukang(ctx, kode, kunci, func(tx pgx.Tx, t toko) (bool, error) {
		if kursi < 1 || kursi > jumlahKursi {
			return false, ErrKursi
		}
		if slices.Contains(t.kursiBuka, kursi) == buka {
			return false, nil
		}
		baru := append(slices.Clone(t.kursiBuka), kursi)
		if !buka {
			if len(t.kursiBuka) == 1 {
				return false, ErrKursi
			}
			// Kursi yang terisi tidak bisa ditutup.
			if err := kursiKosong(ctx, tx, t, kursi); err != nil {
				return false, err
			}
			baru = slices.DeleteFunc(slices.Clone(t.kursiBuka), func(n int) bool { return n == kursi })
		}
		slices.Sort(baru)
		if _, err := tx.Exec(ctx, `update toko set kursi_buka = $2 where kode = $1`, kode, baru); err != nil {
			return false, fmt.Errorf("mengatur kursi: %w", err)
		}
		return true, nil
	})
}

// ubah adalah satu-satunya jalan mengubah toko yang sudah ada. Baris toko dikunci
// sampai commit, jadi perubahan pada satu toko berjalan bergantian. f melaporkan
// apakah ada yang berubah; hanya perubahan yang menaikkan versi.
func (g *Gudang) ubah(ctx context.Context, kode string, f func(pgx.Tx, toko) (bool, error)) (Keadaan, error) {
	tx, err := g.pool.Begin(ctx)
	if err != nil {
		return Keadaan{}, fmt.Errorf("memulai transaksi: %w", err)
	}
	defer tx.Rollback(ctx)

	t, err := bacaToko(ctx, tx, kode, "for update")
	if err != nil {
		return Keadaan{}, err
	}
	// Jam dibaca setelah kunci didapat, supaya urutannya sama dengan urutan versi.
	if err := g.masihBerlaku(t); err != nil {
		return Keadaan{}, err
	}
	berubah, err := f(tx, t)
	if err != nil {
		return Keadaan{}, err
	}
	if berubah {
		if _, err := tx.Exec(ctx, `update toko set versi = versi + 1 where kode = $1`, kode); err != nil {
			return Keadaan{}, fmt.Errorf("menaikkan versi: %w", err)
		}
	}
	// Dibaca ulang karena f bisa mengubah baris toko.
	if t, err = bacaToko(ctx, tx, kode, ""); err != nil {
		return Keadaan{}, err
	}
	k, err := baca(ctx, tx, t, g.sekarang())
	if err != nil {
		return Keadaan{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Keadaan{}, fmt.Errorf("menyimpan perubahan: %w", err)
	}
	return k, nil
}

// ubahTukang adalah ubah yang memeriksa kunci tukang cukur sebelum aturan apa pun.
func (g *Gudang) ubahTukang(ctx context.Context, kode, kunci string, f func(pgx.Tx, toko) (bool, error)) (Keadaan, error) {
	return g.ubah(ctx, kode, func(tx pgx.Tx, t toko) (bool, error) {
		if err := cocok(kunci, t.kunciHash); err != nil {
			return false, err
		}
		return f(tx, t)
	})
}

// potret menjalankan f pada satu potret database yang hanya dibaca.
func (g *Gudang) potret(ctx context.Context, kode string, f func(pgx.Tx, toko) error) error {
	tx, err := g.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return fmt.Errorf("memulai transaksi: %w", err)
	}
	defer tx.Rollback(ctx)

	t, err := bacaToko(ctx, tx, kode, "")
	if err != nil {
		return err
	}
	if err := g.masihBerlaku(t); err != nil {
		return err
	}
	return f(tx, t)
}

func (g *Gudang) masihBerlaku(t toko) error {
	if g.sekarang().Sub(t.dibuat) >= umurToko {
		return ErrBerakhir
	}
	return nil
}

// bacaToko membaca baris toko; akhiran diisi "for update" untuk menguncinya.
func bacaToko(ctx context.Context, tx pgx.Tx, kode, akhiran string) (toko, error) {
	t := toko{kode: kode}
	err := tx.QueryRow(ctx,
		`select kunci_hash, kursi_buka, nomor_terakhir, versi, dibuat from toko where kode = $1 `+akhiran, kode,
	).Scan(&t.kunciHash, &t.kursiBuka, &t.nomorTerakhir, &t.versi, &t.dibuat)
	if errors.Is(err, pgx.ErrNoRows) {
		return toko{}, ErrTidakAda
	}
	if err != nil {
		return toko{}, fmt.Errorf("membaca toko: %w", err)
	}
	return t, nil
}

// baca menyusun Keadaan beserta perkiraan giliran.
func baca(ctx context.Context, tx pgx.Tx, t toko, kini time.Time) (Keadaan, error) {
	k := Keadaan{
		Kode:     t.kode,
		Versi:    t.versi,
		Sekarang: kini,
		Berakhir: t.dibuat.UTC().Add(umurToko),
		Kursi:    make([]Kursi, jumlahKursi),
		Menunggu: []Tunggu{},
		Dilewati: []int{},
	}
	for i := range k.Kursi {
		k.Kursi[i] = Kursi{Kursi: i + 1, Buka: slices.Contains(t.kursiBuka, i+1)}
	}

	rows, err := tx.Query(ctx,
		`select nomor, status, kursi, dipanggil from nomor
		where kode = $1 and status in ('menunggu', 'dipanggil', 'dilewati') order by nomor`, t.kode)
	if err != nil {
		return Keadaan{}, fmt.Errorf("membaca antrean: %w", err)
	}
	var (
		nomor     int
		status    string
		kursi     *int
		dipanggil *time.Time
		lama      [jumlahKursi]*time.Duration // lama layanan berjalan per kursi
	)
	_, err = pgx.ForEachRow(rows, []any{&nomor, &status, &kursi, &dipanggil}, func() error {
		switch status {
		case "menunggu":
			k.Menunggu = append(k.Menunggu, Tunggu{Nomor: nomor})
		case "dilewati":
			k.Dilewati = append(k.Dilewati, nomor)
		case "dipanggil":
			n, d := nomor, kini.Sub(*dipanggil)
			k.Kursi[*kursi-1].Nomor = &n
			lama[*kursi-1] = &d
		}
		return nil
	})
	if err != nil {
		return Keadaan{}, fmt.Errorf("membaca antrean: %w", err)
	}

	rows, err = tx.Query(ctx,
		`select dipanggil, selesai from nomor
		where kode = $1 and status = 'selesai' order by selesai desc, nomor desc limit 5`, t.kode)
	if err != nil {
		return Keadaan{}, fmt.Errorf("membaca layanan terakhir: %w", err)
	}
	var mulai, akhir time.Time
	var terakhir []time.Duration
	_, err = pgx.ForEachRow(rows, []any{&mulai, &akhir}, func() error {
		terakhir = append(terakhir, akhir.Sub(mulai))
		return nil
	})
	if err != nil {
		return Keadaan{}, fmt.Errorf("membaca layanan terakhir: %w", err)
	}

	var berjalan []*time.Duration
	for i, c := range k.Kursi {
		if c.Buka {
			berjalan = append(berjalan, lama[i])
		}
	}
	for i, d := range Perkiraan(RataRata(terakhir), berjalan, len(k.Menunggu)) {
		k.Menunggu[i].Giliran = kini.Add(d)
	}
	return k, nil
}

// kursiKosong memastikan kursi ada, terbuka, dan tidak sedang melayani.
func kursiKosong(ctx context.Context, tx pgx.Tx, t toko, kursi int) error {
	if !slices.Contains(t.kursiBuka, kursi) {
		return ErrKursi
	}
	var terisi bool
	err := tx.QueryRow(ctx,
		`select exists (select 1 from nomor where kode = $1 and kursi = $2 and status = 'dipanggil')`,
		t.kode, kursi).Scan(&terisi)
	if err != nil {
		return fmt.Errorf("memeriksa kursi: %w", err)
	}
	if terisi {
		return ErrKursi
	}
	return nil
}

// pindah menjalankan perpindahan status; tanpa baris yang cocok berarti ErrStatus.
func pindah(ctx context.Context, tx pgx.Tx, sql string, arg ...any) (bool, error) {
	tag, err := tx.Exec(ctx, sql, arg...)
	if err != nil {
		return false, fmt.Errorf("mengubah status nomor: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return false, ErrStatus
	}
	return true, nil
}

func hashKunci(kunci string) []byte {
	h := sha256.Sum256([]byte(kunci))
	return h[:]
}

func cocok(kunci string, hash []byte) error {
	if subtle.ConstantTimeCompare(hashKunci(kunci), hash) != 1 {
		return ErrKunci
	}
	return nil
}

// kunciAcak membuat kunci dari 32 byte acak.
func kunciAcak() string {
	b := make([]byte, 32)
	rand.Read(b) // sejak Go 1.24 tidak pernah gagal
	return base64.RawURLEncoding.EncodeToString(b)
}

// kodeAcak membuat kode toko 8 huruf kecil atau angka.
func kodeAcak() (string, error) {
	const abjad = "abcdefghijklmnopqrstuvwxyz0123456789"
	b := make([]byte, 8)
	for i := range b {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(abjad))))
		if err != nil {
			return "", fmt.Errorf("membuat kode toko: %w", err)
		}
		b[i] = abjad[n.Int64()]
	}
	return string(b), nil
}

// rapikanNama membuang byte yang ditolak PostgreSQL dan memangkas ke 30 karakter.
func rapikanNama(nama string) string {
	nama = strings.ReplaceAll(strings.ToValidUTF8(nama, ""), "\x00", "")
	r := []rune(strings.TrimSpace(nama))
	if len(r) > maksNama {
		r = r[:maksNama]
	}
	return strings.TrimSpace(string(r))
}
