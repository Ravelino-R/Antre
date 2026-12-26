// Menyalakan seluruh aplikasi di komputer ini: PostgreSQL, server Go, dan tampilan hasil build.
// Dipakai tes Playwright dan `npm run lokal`.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { rmSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, preview } from 'vite'

const web = join(import.meta.dirname, '..')

/**
 * Pustaka ini memasang pendengar 'exit' yang hanya mencetak peringatan, karena
 * database sudah dimatikan sendiri lewat henti. Pendengar itu dilepas lagi.
 */
async function muatPostgres() {
  const lama = process.listeners('exit')
  const { default: EmbeddedPostgres } = await import('embedded-postgres')
  for (const p of process.listeners('exit')) if (!lama.includes(p)) process.off('exit', p)
  return EmbeddedPostgres
}

const portBebas = () =>
  new Promise<number>((selesai, gagal) => {
    const s = createServer().on('error', gagal)
    s.listen(0, () => {
      const { port } = s.address() as { port: number }
      s.close(() => selesai(port))
    })
  })

/** Server Go. Fungsi yang dikembalikan mematikannya. */
export async function jalankanServer({ biner, database, port, asal }: Aplikasi) {
  let log = ''
  const proses: ChildProcess = spawn(biner, {
    env: { ...process.env, DATABASE_URL: database, PORT: String(port), ASAL: asal },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  proses.stderr!.on('data', (d) => (log = (log + d).slice(-4_000)))
  const keluar = new Promise<void>((selesai) => proses.once('exit', () => selesai()))
  const matikan = async () => {
    proses.kill()
    await keluar
  }
  for (const akhir = Date.now() + 30_000; Date.now() < akhir && proses.exitCode === null; ) {
    const sehat = await fetch(`http://localhost:${port}/sehat`).then((r) => r.ok, () => false)
    if (sehat) return matikan
    await new Promise((lanjut) => setTimeout(lanjut, 100))
  }
  await matikan()
  throw new Error(`server Go tidak menyala:\n${log}`)
}

export interface Aplikasi {
  biner: string // server yang sudah dibangun, belum dijalankan
  database: string
  port: number // port server Go
  asal: string // asal tampilan, untuk CORS
}

/**
 * Menyiapkan database, membangun server dan tampilan, lalu menyajikan tampilan.
 * Server dijalankan terpisah lewat jalankanServer. Database sementara hanya
 * dibuat kalau DATABASE_UJI kosong.
 */
export async function siapkan(portWeb?: number): Promise<Aplikasi & { henti: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), 'antre-lokal-'))
  const hapus = () => rmSync(dir, { recursive: true, force: true, maxRetries: 10 })
  process.once('exit', hapus) // juga kalau berhenti lewat Ctrl+C
  const beres: (() => unknown)[] = [hapus]
  const henti = async () => {
    for (const f of beres.splice(0).reverse()) await f()
  }
  try {
    let database = process.env.DATABASE_UJI
    if (!database) {
      const EmbeddedPostgres = await muatPostgres()
      const port = await portBebas()
      const pg = new EmbeddedPostgres({
        databaseDir: join(dir, 'data'),
        port,
        user: 'postgres',
        password: 'postgres',
        persistent: false,
        autoRehydrateSymlinks: true, // Linux dan macOS, kalau skrip pasang paketnya tidak dijalankan
        initdbFlags: ['--encoding=UTF8', '--locale=C'],
        onLog: () => {},
      })
      await pg.initialise()
      await pg.start()
      beres.push(() => pg.stop())
      database = `postgres://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`
    }

    const biner = join(dir, process.platform === 'win32' ? 'antre.exe' : 'antre')
    execFileSync('go', ['build', '-o', biner, '.'], { cwd: join(web, '..', 'server'), stdio: 'inherit' })

    const port = await portBebas()
    portWeb ??= await portBebas()
    process.env.VITE_API = `http://localhost:${port}`
    const outDir = join(dir, 'dist')
    await build({ root: web, logLevel: 'warn', build: { outDir, emptyOutDir: true } })
    const tampilan = await preview({ root: web, build: { outDir }, preview: { port: portWeb, strictPort: true } })
    beres.push(() => tampilan.close())

    return { biner, database, port, asal: `http://localhost:${portWeb}`, henti }
  } catch (e) {
    await henti()
    throw e
  }
}
