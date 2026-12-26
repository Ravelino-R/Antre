create table if not exists toko (
	kode           text primary key,
	kunci_hash     bytea not null,
	kursi_buka     int[] not null,
	nomor_terakhir int not null,
	versi          bigint not null,
	dibuat         timestamptz not null
);

create table if not exists nomor (
	kode       text not null references toko (kode) on delete cascade,
	nomor      int not null,
	kunci_hash bytea not null,
	nama       text not null,
	status     text not null check (status in ('menunggu', 'dipanggil', 'selesai', 'batal', 'dilewati')),
	kursi      int,
	dipanggil  timestamptz,
	selesai    timestamptz,
	primary key (kode, nomor),
	unique (kode, kunci_hash)
);

-- Pengaman kedua: satu kursi hanya melayani satu nomor.
create unique index if not exists nomor_satu_per_kursi on nomor (kode, kursi) where status = 'dipanggil';
