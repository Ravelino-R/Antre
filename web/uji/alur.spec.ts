import { test as dasar, expect, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test'
import { jalankanServer, type Aplikasi } from './nyalakan.ts'

const aplikasi = (): Aplikasi => JSON.parse(process.env.ANTRE_APLIKASI!)

interface Server {
  mati(): Promise<void>
  hidup(): Promise<void>
}

const test = dasar.extend<object, { server: Server }>({
  server: [
    async ({}, pakai) => {
      let matikan = await jalankanServer(aplikasi())
      await pakai({
        mati: () => matikan(),
        hidup: async () => void (matikan = await jalankanServer(aplikasi())),
      })
      await matikan()
    },
    { scope: 'worker', auto: true },
  ],
})

interface Demo {
  kode: string
  kunci: string
}

const api = () => `http://localhost:${aplikasi().port}/api/toko`
const toko = (kode: string) => `${api()}/${kode}`

let tamu = 0
async function buatDemo(request: APIRequestContext): Promise<Demo> {
  // Server membatasi demo baru per alamat IP, jadi tiap demo tes memakai alamat sendiri.
  const jawaban = await request.post(api(), { headers: { 'X-Real-IP': `10.0.0.${++tamu}` } })
  expect(jawaban.status()).toBe(201)
  const { kunci, keadaan } = await jawaban.json()
  return { kode: keadaan.kode, kunci }
}

/** Aksi tukang cukur langsung ke server, tanpa layar. */
async function aksi(request: APIRequestContext, { kode, kunci }: Demo, ...jalur: string[]) {
  for (const j of jalur) {
    const jawaban = await request.post(`${toko(kode)}/${j}`, { headers: { Authorization: `Bearer ${kunci}` } })
    expect(jawaban.status(), j).toBe(200)
  }
}

const menunggu = async (request: APIRequestContext, kode: string): Promise<number> =>
  (await (await request.get(toko(kode))).json()).menunggu.length

async function layarTukang(page: Page, { kode, kunci }: Demo) {
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [`antre:tukang:${kode}`, kunci])
  await page.goto(`#/t/${kode}`)
}

/** HP pelanggan: konteks sendiri, jadi penyimpanannya terpisah dari tukang cukur. */
async function hpBaru(browser: Browser, kode: string) {
  const konteks = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true })
  const hp = await konteks.newPage()
  await hp.goto(`#/a/${kode}`)
  return { konteks, hp }
}

async function ambilNomor(hp: Page) {
  await hp.getByRole('button', { name: 'Ambil nomor' }).click()
  await expect(hp.getByRole('button', { name: 'Batalkan' })).toBeVisible()
}

/** Tombol yang baru muncul atau bergeser mengabaikan ketukan 600 ms, tanpa tanda yang bisa ditunggu. */
const tungguTombolSiap = (page: Page) => page.waitForTimeout(700)

async function ketuk(tombol: Locator) {
  await expect(tombol).toBeEnabled()
  await tungguTombolSiap(tombol.page())
  await tombol.click()
}

/** Dua ketukan di titik yang sama pada tombol ini; `antara` menunggu di antaranya. */
async function ketukDuaKali(tombol: Locator, antara?: () => Promise<unknown>) {
  const page = tombol.page()
  await tombol.scrollIntoViewIfNeeded()
  const kotak = (await tombol.boundingBox())!
  const titik = [kotak.x + kotak.width / 2, kotak.y + kotak.height / 2] as const
  await page.mouse.click(...titik)
  await antara?.()
  await page.mouse.click(...titik)
  return titik
}

/** Permintaan yang mengubah antrean, dicatat dengan bagian alamat setelah kode. */
function catatPerubahan(page: Page): string[] {
  const daftar: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' || r.method() === 'PUT') daftar.push(r.url().replace(/^.*\/api\/toko\/?\w*\/?/, ''))
  })
  return daftar
}

// Empat nomor contoh dihabiskan, jadi nomor berikutnya yang diambil langsung mendapat giliran.
const habiskan = ['nomor/11/selesai', ...[12, 13, 14].flatMap((n) => ['kursi/2/panggil', `nomor/${n}/selesai`])]

test('tukang cukur memanggil, HP berubah tanpa dimuat ulang', async ({ page, browser, request }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Coba demo' }).click()
  await expect(page).toHaveURL(/#\/t\/[a-z0-9]{8}$/)
  const kode = page.url().slice(-8)
  const kunci = await page.evaluate((k) => localStorage.getItem(`antre:tukang:${k}`)!, kode)
  await aksi(request, { kode, kunci }, ...habiskan)

  const { hp } = await hpBaru(browser, kode)
  await ambilNomor(hp)
  await hp.evaluate(() => Object.assign(window, { tanda: true }))
  await ketuk(page.getByRole('region', { name: 'Kursi 2' }).getByRole('button', { name: 'Panggil A-015' }))

  await expect(hp.getByRole('heading', { name: 'Giliran Anda, Kursi 2' })).toBeVisible()
  expect(await hp.evaluate(() => 'tanda' in window), 'HP tidak dimuat ulang').toBe(true)
})

test('HP offline melewatkan panggilan, lalu menampilkannya saat online lagi', async ({ browser, request, server }) => {
  const demo = await buatDemo(request)
  await aksi(request, demo, ...habiskan)
  const { konteks, hp } = await hpBaru(browser, demo.kode)
  await ambilNomor(hp)

  await konteks.setOffline(true)
  // setOffline di Chromium tidak memutus aliran yang sudah terbuka, padahal HP yang
  // kehilangan jaringan memutusnya. Server dimulai ulang supaya aliran itu putus.
  await server.mati()
  await server.hidup()
  await expect(hp.getByText('Menyambung ulang')).toBeVisible()
  await aksi(request, demo, 'kursi/2/panggil')
  // Tanpa ini tes tidak membuktikan apa-apa: panggilan belum boleh sampai.
  await expect(hp.getByRole('heading', { name: 'Anda berikutnya' })).toBeVisible()

  await konteks.setOffline(false)
  await expect(hp.getByRole('heading', { name: 'Giliran Anda, Kursi 2' })).toBeVisible({ timeout: 20_000 })
})

test('ketuk "Ambil nomor" dua kali menghasilkan satu nomor', async ({ browser, request }) => {
  const demo = await buatDemo(request)
  const { hp } = await hpBaru(browser, demo.kode)
  const terkirim = catatPerubahan(hp)
  // Jawaban diperlambat supaya ketukan kedua tiba selagi yang pertama berjalan.
  await hp.route('**/nomor', async (r) => {
    await new Promise((lanjut) => setTimeout(lanjut, 1_000))
    await r.continue()
  })
  await ketukDuaKali(hp.getByRole('button', { name: 'Ambil nomor' }))

  await expect(hp.getByRole('button', { name: 'Batalkan' })).toBeVisible()
  await expect(hp.getByText('A-015')).toBeVisible()
  expect(terkirim).toEqual(['nomor'])
  expect(await menunggu(request, demo.kode)).toBe(4)
})

test('layar tukang cukur tanpa kunci menjelaskan, tanpa tombol "Panggil"', async ({ page, request }) => {
  const { kode } = await buatDemo(request)
  await page.goto(`#/t/${kode}`)
  await expect(page.getByText('Layar ini hanya bisa dipakai di browser yang membuat demonya.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Coba demo' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Panggil/ })).toHaveCount(0)
})

test('ketuk ganda "Tutup kursi" tidak melewati pelanggan di kursi lain', async ({ page, request }) => {
  const demo = await buatDemo(request)
  await aksi(request, demo, 'nomor/11/selesai', 'kursi/2/panggil') // kursi 1 kosong, kursi 2 melayani
  await page.setViewportSize({ width: 375, height: 812 })
  await layarTukang(page, demo)
  const tutup = page.getByRole('button', { name: 'Tutup kursi' })
  await expect(tutup).toBeVisible()
  await tungguTombolSiap(page)
  const terkirim = catatPerubahan(page)

  const titik = await ketukDuaKali(tutup, () => expect(page.getByRole('heading', { name: 'Kursi 1' })).toBeHidden())

  await page.waitForTimeout(500) // memberi waktu permintaan yang tidak boleh ada
  expect(terkirim).toEqual(['kursi/1'])
  // Ketukan kedua memang jatuh di tombol "Lewati" yang naik ke tempat itu.
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.textContent, titik)).toBe('Lewati')
  await expect(page.getByRole('region', { name: 'Kursi 2' }).getByText('A-012')).toBeVisible()
})

test('nomor pelanggan bertahan setelah halaman dimuat ulang', async ({ browser, request }) => {
  const demo = await buatDemo(request)
  const { hp } = await hpBaru(browser, demo.kode)
  await ambilNomor(hp)
  await hp.reload()
  await expect(hp.getByText('A-015')).toBeVisible()
  await expect(hp.getByRole('heading', { name: '3 orang lagi' })).toBeVisible()
  expect(await menunggu(request, demo.kode)).toBe(4)
})

test('TV mengumumkan panggilan baru, bukan keadaan awal', async ({ page, request }) => {
  const demo = await buatDemo(request)
  await page.goto(`#/tv/${demo.kode}`)
  await expect(page.getByText('A-011')).toBeVisible()
  const pengumuman = page.locator('[aria-live="assertive"]')
  await expect(pengumuman).toHaveText('')

  await aksi(request, demo, 'kursi/2/panggil')
  await expect(pengumuman).toHaveText('Nomor A-012, silakan ke kursi 2.')
})

test('server mati lalu hidup lagi, HP pulih sendiri', async ({ browser, request, server }) => {
  const demo = await buatDemo(request)
  await aksi(request, demo, ...habiskan)
  const { hp } = await hpBaru(browser, demo.kode)
  await ambilNomor(hp)

  await server.mati()
  await expect(hp.getByText('Menyambung ulang')).toBeVisible()
  await server.hidup()
  await expect(hp.getByText('Menyambung ulang')).toBeHidden({ timeout: 30_000 })

  await aksi(request, demo, 'kursi/2/panggil')
  await expect(hp.getByRole('heading', { name: 'Giliran Anda, Kursi 2' })).toBeVisible()
})
