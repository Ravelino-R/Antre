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

async function tengah(tombol: Locator) {
  await tombol.scrollIntoViewIfNeeded()
  const kotak = (await tombol.boundingBox())!
  return [kotak.x + kotak.width / 2, kotak.y + kotak.height / 2] as const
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
  test.setTimeout(90_000) // sambung ulang bisa berjeda sampai 30 detik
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
  // Tanpa ini tes tidak membuktikan apa-apa. Server sudah hidup lagi, jadi percobaan
  // sambung yang gagal sesudah panggilan berarti HP memang offline dan belum tahu.
  await hp.waitForEvent('requestfailed', (r) => r.url() === toko(demo.kode))
  await expect(hp.getByRole('heading', { name: 'Anda berikutnya' })).toBeVisible()

  await konteks.setOffline(false)
  await expect(hp.getByRole('heading', { name: 'Giliran Anda, Kursi 2' })).toBeVisible({ timeout: 35_000 })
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
  const titik = await tengah(hp.getByRole('button', { name: 'Ambil nomor' }))
  await hp.mouse.click(...titik)
  await hp.mouse.click(...titik)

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

  const titik = await tengah(tutup)
  // Ketukan kedua dikirim dari dalam halaman begitu kursi 1 hilang. Kalau ditunggu
  // dari luar, mesin yang lambat bisa melewati masa tahan 600 ms.
  const ketukanKedua = page.evaluate(
    ([x, y]) =>
      new Promise<string | null>((selesai) => {
        const amati = new MutationObserver(() => {
          if (document.getElementById('kursi-1')) return
          amati.disconnect()
          requestAnimationFrame(() => {
            const kena = document.elementFromPoint(x, y) as HTMLElement
            kena.click()
            selesai(kena.textContent)
          })
        })
        amati.observe(document.body, { childList: true, subtree: true })
      }),
    titik,
  )
  await page.mouse.click(...titik)
  // Ketukan kedua memang jatuh di tombol "Lewati" yang naik ke tempat itu.
  expect(await ketukanKedua).toBe('Lewati')

  await page.waitForTimeout(500) // memberi waktu permintaan yang tidak boleh ada
  expect(terkirim).toEqual(['kursi/1'])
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
  test.setTimeout(90_000) // sambung ulang bisa berjeda sampai 30 detik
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

/** Menarik dari tengah tombol sejauh `jarak` px ke bawah, lalu melepasnya. */
async function tarikMouse(tombol: Locator, jarak: number) {
  const [x, y] = await tengah(tombol)
  await tombol.page().mouse.move(x, y)
  await tombol.page().mouse.down()
  await tombol.page().mouse.move(x, y + jarak, { steps: 6 })
  await tombol.page().mouse.up()
}

async function tarikJari(tombol: Locator, jarak: number) {
  const [x, y] = await tengah(tombol)
  const cdp = await tombol.page().context().newCDPSession(tombol.page())
  const kirim = (type: 'touchStart' | 'touchMove' | 'touchEnd', titik: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: titik })
  await kirim('touchStart', [{ x, y }])
  for (let i = 1; i <= 6; i++) await kirim('touchMove', [{ x, y: y + (jarak * i) / 6 }])
  await kirim('touchEnd', [])
}

test('karcis: tarikan pendek atau ke samping tidak mengambil nomor', async ({ browser, request }) => {
  const demo = await buatDemo(request)
  const { hp } = await hpBaru(browser, demo.kode)
  const terkirim = catatPerubahan(hp)
  const karcis = hp.getByRole('button', { name: 'Ambil nomor' })
  await tarikMouse(karcis, 50)
  await tarikJari(karcis, 50)
  const [x, y] = await tengah(karcis)
  await hp.mouse.move(x, y)
  await hp.mouse.down()
  await hp.mouse.move(x + 60, y, { steps: 4 })
  await hp.mouse.up()
  await hp.waitForTimeout(500) // memberi waktu permintaan yang tidak boleh ada
  expect(terkirim).toEqual([])
  // Tarikan jari tidak diikuti klik; papan ketik sesudahnya tetap berfungsi.
  await tarikJari(karcis, 30)
  await karcis.press('Enter')
  await expect(hp.getByText('A-015')).toBeVisible()
  expect(terkirim).toEqual(['nomor'])
})

const caraAmbil: [string, (hp: Page) => Promise<void>][] = [
  ['ditarik dengan mouse', (hp) => tarikMouse(hp.getByRole('button', { name: 'Ambil nomor' }), 80)],
  ['ditarik dengan jari', (hp) => tarikJari(hp.getByRole('button', { name: 'Ambil nomor' }), 80)],
  ['diketuk jari', (hp) => hp.getByRole('button', { name: 'Ambil nomor' }).tap()],
  ['Enter', (hp) => hp.getByRole('button', { name: 'Ambil nomor' }).press('Enter')],
  ['spasi', (hp) => hp.getByRole('button', { name: 'Ambil nomor' }).press('Space')],
  ['Enter di kolom nama', (hp) => hp.getByLabel('Nama panggilan').press('Enter')],
]
for (const [cara, lakukan] of caraAmbil) {
  test(`karcis ${cara}: tepat satu nomor, dan namanya ikut`, async ({ browser, request }) => {
    const demo = await buatDemo(request)
    const { hp } = await hpBaru(browser, demo.kode)
    const terkirim = catatPerubahan(hp)
    await hp.getByLabel('Nama panggilan').fill('Si Uji')
    await lakukan(hp)
    await expect(hp.getByRole('heading', { name: '3 orang lagi' })).toBeVisible()
    await hp.waitForTimeout(500) // memberi waktu permintaan kedua yang tidak boleh ada
    expect(terkirim).toEqual(['nomor'])
    expect(await menunggu(request, demo.kode)).toBe(4)
    const nama = await request.get(`${toko(demo.kode)}/nama`, { headers: { Authorization: `Bearer ${demo.kunci}` } })
    expect((await nama.json())[15]).toBe('Si Uji')
  })
}

test('karcis kembali dengan pesan saat gagal, lalu bisa ditarik lagi', async ({ browser, request }) => {
  const demo = await buatDemo(request)
  const { hp } = await hpBaru(browser, demo.kode)
  const karcis = hp.getByRole('button', { name: 'Ambil nomor' })
  let gagalkan = () => {}
  await hp.route('**/nomor', async (r) => {
    await new Promise<void>((lanjut) => (gagalkan = lanjut))
    await r.abort()
  })
  await tarikMouse(karcis, 80)
  await expect(hp.getByRole('status').filter({ hasText: 'Mengambil nomor' })).toBeVisible()
  await expect(karcis).toBeDisabled()
  gagalkan()
  await expect(hp.getByRole('alert')).toHaveText('Server tidak bisa dihubungi.')
  await expect(karcis).toBeEnabled()
  await expect(karcis).toBeInViewport()
  await hp.unroute('**/nomor')
  await tungguTombolSiap(hp)
  await tarikMouse(karcis, 80)
  await expect(hp.getByText('A-015')).toBeVisible()
  expect(await menunggu(request, demo.kode)).toBe(4)
})

test('jawaban lambat: ketukan ulang di karcis tidak membatalkan nomor', async ({ browser, request }) => {
  const demo = await buatDemo(request)
  const { hp } = await hpBaru(browser, demo.kode)
  const terkirim = catatPerubahan(hp)
  await hp.route('**/nomor', async (r) => {
    await new Promise((lanjut) => setTimeout(lanjut, 1_000)) // lebih lama dari kunci ketukan pertama
    await r.continue()
  })
  // Begitu "Batalkan" muncul, ketukan yang terlambat jatuh tepat di atasnya.
  const terlambat = hp.evaluate(
    () =>
      new Promise<void>((selesai) => {
        new MutationObserver((_, amati) => {
          const batal = document.querySelector<HTMLElement>('[data-tombol="batalkan"]')
          if (!batal) return
          amati.disconnect()
          requestAnimationFrame(() => {
            batal.click()
            selesai()
          })
        }).observe(document.body, { childList: true, subtree: true })
      }),
  )
  await hp.getByRole('button', { name: 'Ambil nomor' }).click()
  await terlambat
  await hp.waitForTimeout(500)
  expect(terkirim).toEqual(['nomor'])
  expect(await menunggu(request, demo.kode)).toBe(4)
})

test('HP bergetar saat dipanggil, bukan saat halaman dibuka', async ({ browser, request }) => {
  const demo = await buatDemo(request)
  await aksi(request, demo, ...habiskan)
  const { hp } = await hpBaru(browser, demo.kode)
  await hp.addInitScript(() => {
    const getar: unknown[] = []
    Object.assign(window, { getar })
    navigator.vibrate = (pola) => getar.push(pola) > 0
  })
  await hp.reload()
  const getaran = () => hp.evaluate(() => (window as unknown as { getar: unknown[] }).getar.length)
  await ambilNomor(hp)
  expect(await getaran()).toBe(0)
  await aksi(request, demo, 'kursi/2/panggil')
  await expect(hp.getByRole('heading', { name: 'Giliran Anda, Kursi 2' })).toBeVisible()
  expect(await getaran()).toBe(1)
  await hp.reload()
  await expect(hp.getByRole('heading', { name: 'Giliran Anda, Kursi 2' })).toBeVisible()
  expect(await getaran()).toBe(0)
})

/** AudioContext tiruan yang mencatat kapan nada mulai. `resume` menggantung kalau tidak diizinkan. */
const palsukanSuara = (page: Page, boleh: boolean) =>
  page.addInitScript((boleh) => {
    const nada: number[] = []
    const simpul = () => ({
      frequency: {},
      gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect: (tujuan: unknown) => tujuan,
      start: (kapan: number) => nada.push(kapan),
      stop() {},
    })
    Object.assign(window, {
      nada,
      AudioContext: class {
        state = 'suspended'
        currentTime = 0
        createOscillator = simpul
        createGain = simpul
        async resume() {
          if (!boleh) return new Promise(() => {})
          this.state = 'running'
        }
      },
    })
  }, boleh)

test('TV: bunyi mati sejak awal, dan sekali untuk satu pembaruan walaupun dua kursi berubah', async ({ page, request }) => {
  const demo = await buatDemo(request)
  await aksi(request, demo, 'nomor/11/selesai')
  await palsukanSuara(page, true)
  // Siaran diganti keadaan yang diatur tes, supaya dua kursi berubah dalam satu pembaruan.
  let k = await (await request.get(toko(demo.kode))).json()
  await page.route(toko(demo.kode), (r) => r.fulfill({ json: k, headers: { 'Access-Control-Allow-Origin': '*' } }))
  await page.route('**/langsung', (r) =>
    r.fulfill({
      contentType: 'text/event-stream',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: `data: ${JSON.stringify(k)}\n\n`,
    }),
  )
  const nada = () => page.evaluate(() => (window as unknown as { nada: number[] }).nada)
  const panggil = (a: number | null, b: number | null) => {
    k = { ...k, versi: k.versi + 1, kursi: k.kursi.map((c: object, i: number) => ({ ...c, nomor: i === 0 ? a : i === 1 ? b : null })) }
  }
  const pengumuman = page.locator('[aria-live="assertive"]')
  await page.goto(`#/tv/${demo.kode}`)
  await expect(page.getByRole('button', { name: 'Nyalakan bunyi' })).toBeVisible()

  panggil(12, null)
  await expect(pengumuman).toHaveText('Nomor A-012, silakan ke kursi 1.', { timeout: 20_000 })
  expect(await nada()).toEqual([])

  await page.getByRole('button', { name: 'Nyalakan bunyi' }).click()
  await expect(page.getByRole('button', { name: 'Matikan bunyi' })).toBeVisible()
  expect(await nada()).toEqual([])
  panggil(13, 14)
  await expect(pengumuman).toHaveText('Nomor A-013, silakan ke kursi 1. Nomor A-014, silakan ke kursi 2.', { timeout: 20_000 })
  expect(await nada()).toEqual([0, 0.18]) // satu bunyi: dua nada berurutan
})

test('TV: tombol bunyi tidak mengaku menyala kalau browser menahannya', async ({ page, request }) => {
  const demo = await buatDemo(request)
  await palsukanSuara(page, false)
  await page.goto(`#/tv/${demo.kode}`)
  await page.getByRole('button', { name: 'Nyalakan bunyi' }).click()
  await aksi(request, demo, 'kursi/2/panggil')
  await expect(page.locator('[aria-live="assertive"]')).toHaveText('Nomor A-012, silakan ke kursi 2.')
  await expect(page.getByRole('button', { name: 'Nyalakan bunyi' })).toBeVisible()
})

/** Mencatat titik awal tiap luncuran nomor, lewat Element.animate. */
const catatLuncuran = (page: Page) =>
  page.addInitScript(() => {
    const luncuran: string[] = []
    Object.assign(window, { luncuran })
    const asli = Element.prototype.animate
    Element.prototype.animate = function (...isi) {
      luncuran.push(`${(this as HTMLElement).dataset.n} ${(isi[0] as Keyframe[])[0].transform}`)
      return asli.apply(this, isi)
    }
  })
const luncuran = (page: Page) => page.evaluate(() => (window as unknown as { luncuran: string[] }).luncuran.splice(0))
const letak = (page: Page, nomor: number) =>
  page.locator(`[data-n="${nomor}"]`).evaluate((e: HTMLElement) => [e.offsetLeft, e.offsetTop])

/** HP yang sudah punya nomor 15, dengan animasi kemunculannya sudah selesai. */
async function hpMenunggu(browser: Browser, kode: string) {
  const { hp } = await hpBaru(browser, kode)
  await catatLuncuran(hp)
  await hp.reload()
  await ambilNomor(hp)
  await hp.waitForTimeout(1_000)
  expect(await luncuran(hp)).toEqual([])
  return hp
}

test('jalur maju tepat satu langkah', async ({ browser, request }) => {
  const demo = await buatDemo(request)
  const hp = await hpMenunggu(browser, demo.kode)
  await aksi(request, demo, 'kursi/2/panggil')
  await expect(hp.getByRole('heading', { name: '2 orang lagi' })).toBeVisible()
  expect(await luncuran(hp)).toEqual([13, 14, 15].map((n) => `${n} translate(52px, 0px) scale(1)`))
})

test('jalur diam kalau yang di depan tidak berubah', async ({ page, browser, request }) => {
  const demo = await buatDemo(request)
  const hp = await hpMenunggu(browser, demo.kode)
  await page.goto(`#/tv/${demo.kode}`)
  await expect(page.getByText('A-015')).toBeVisible()
  // Orang lain mengambil nomor di belakangnya. TV menandai siarannya sudah sampai.
  const jawaban = await request.post(`${toko(demo.kode)}/nomor`, {
    headers: { Authorization: 'Bearer kunci-orang-lain-0001' },
    data: { nama: '' },
  })
  expect(jawaban.ok()).toBe(true)
  await aksi(request, demo, 'nomor/11/selesai')
  await expect(page.locator('section').filter({ hasText: 'Kursi 1' })).toContainText('Kosong')
  await hp.waitForTimeout(300)
  expect(await luncuran(hp)).toEqual([])
})

test('tukang cukur: hanya perubahan antrean yang membuat nomor meluncur', async ({ page, request }) => {
  const demo = await buatDemo(request)
  await catatLuncuran(page)
  await layarTukang(page, demo)
  await expect(page.getByText('Mas Poni')).toBeVisible()
  await page.getByRole('button', { name: 'Tautan dan QR' }).click()
  await expect(page.locator('#tautan')).toBeHidden()
  await page.setViewportSize({ width: 375, height: 812 })
  await page.waitForTimeout(300)
  expect(await luncuran(page)).toEqual([])

  const [x, y] = await letak(page, 13)
  await aksi(request, demo, 'kursi/2/panggil')
  await expect(page.getByRole('region', { name: 'Kursi 2' }).getByText('A-012')).toBeVisible()
  const [xBaru, yBaru] = await letak(page, 13)
  expect(await luncuran(page)).toContain(`13 translate(${x - xBaru}px, ${y - yBaru}px) scale(1)`)
})

test('ketukan yang goyah 10 px tetap mengambil satu nomor', async ({ browser, request }) => {
  for (const goyah of [tarikMouse, tarikJari]) {
    const demo = await buatDemo(request)
    const { hp } = await hpBaru(browser, demo.kode)
    const terkirim = catatPerubahan(hp)
    await goyah(hp.getByRole('button', { name: 'Tarik karcis, ambil nomor', exact: true }), 10)
    await expect(hp.getByRole('heading', { name: '3 orang lagi' })).toBeVisible()
    await hp.waitForTimeout(500) // memberi waktu permintaan kedua yang tidak boleh ada
    expect(terkirim).toEqual(['nomor'])
  }
})

test('karcis yang ditarik lalu dikembalikan ke tempatnya tidak mengambil nomor', async ({ browser, request }) => {
  const demo = await buatDemo(request)
  const { hp } = await hpBaru(browser, demo.kode)
  const terkirim = catatPerubahan(hp)
  const [x, y] = await tengah(hp.getByRole('button', { name: 'Ambil nomor' }))
  await hp.mouse.move(x, y)
  await hp.mouse.down()
  await hp.mouse.move(x, y + 80, { steps: 4 })
  await hp.mouse.move(x, y, { steps: 4 })
  await hp.mouse.up()
  await hp.waitForTimeout(500) // memberi waktu permintaan yang tidak boleh ada
  expect(terkirim).toEqual([])
})

/** Memantau jumlah animasi yang berjalan di tiap frame. */
const catatAnimasi = (page: Page) =>
  page.evaluate(() => {
    const catatan = { terbanyak: 0 }
    Object.assign(window, { catatan })
    const lihat = () => {
      catatan.terbanyak = Math.max(catatan.terbanyak, document.getAnimations().length)
      requestAnimationFrame(lihat)
    }
    lihat()
  })
const animasiTerbanyak = (page: Page) =>
  page.evaluate(() => (window as unknown as { catatan: { terbanyak: number } }).catatan.terbanyak)

test('gerak minimal: tidak ada animasi saat mengambil nomor, maju, dan dipanggil', async ({ browser, request }) => {
  const demo = await buatDemo(request)
  await aksi(request, demo, 'nomor/11/selesai', 'kursi/2/panggil', 'nomor/12/selesai', 'kursi/2/panggil', 'nomor/13/selesai')
  const konteks = await browser.newContext({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' })
  const hp = await konteks.newPage()
  await hp.goto(`#/a/${demo.kode}`)
  await catatAnimasi(hp)
  await ambilNomor(hp)
  await expect(hp.getByRole('heading', { name: '1 orang lagi' })).toBeVisible()
  await aksi(request, demo, 'kursi/1/panggil')
  await expect(hp.getByRole('heading', { name: 'Anda berikutnya' })).toBeVisible()
  await aksi(request, demo, 'kursi/2/panggil')
  await expect(hp.getByRole('heading', { name: 'Giliran Anda, Kursi 2' })).toBeVisible()
  await hp.waitForTimeout(300)
  expect(await animasiTerbanyak(hp)).toBe(0)
})

/** Warna yang benar-benar tergambar di dekat sudut kiri bawah elemen. */
async function kuning(elemen: Locator) {
  const page = elemen.page()
  const kotak = (await elemen.boundingBox())!
  const potret = await page.screenshot({ clip: { x: kotak.x + 30, y: kotak.y + kotak.height - 30, width: 1, height: 1 } })
  const [r, g, b] = await page.evaluate(async (isi) => {
    const gambar = await createImageBitmap(await (await fetch(`data:image/png;base64,${isi}`)).blob())
    const kanvas = new OffscreenCanvas(1, 1).getContext('2d')!
    kanvas.drawImage(gambar, 0, 0)
    return [...kanvas.getImageData(0, 0, 1, 1).data]
  }, potret.toString('base64'))
  return r > 180 && g > 200 && b < 120
}

test('kuning hanya di HP yang dipanggil dan kartu TV yang memanggil', async ({ page, browser, request }) => {
  const demo = await buatDemo(request)
  await aksi(request, demo, ...habiskan)
  const { hp } = await hpBaru(browser, demo.kode)
  await ambilNomor(hp)
  const { hp: lain } = await hpBaru(browser, demo.kode)
  await ambilNomor(lain)
  await page.goto(`#/tv/${demo.kode}`)
  const kartu = (kursi: number) => page.locator('section').filter({ hasText: `Kursi ${kursi}` })
  await expect(kartu(2)).toBeVisible()
  for (const e of [hp.locator('main'), lain.locator('main'), kartu(1), kartu(2)]) expect(await kuning(e)).toBe(false)

  await aksi(request, demo, 'kursi/2/panggil')
  await expect.poll(() => kuning(hp.locator('main'))).toBe(true)
  await expect.poll(() => kuning(kartu(2))).toBe(true)
  expect(await kuning(lain.locator('main'))).toBe(false)
  expect(await kuning(kartu(1))).toBe(false)
})

const kursiSimulasi = (page: Page, kursi: number) =>
  page.getByRole('region', { name: `Kursi ${kursi}` }).getByRole('button')

test('beranda: simulasi dimainkan sampai "Giliran Anda" tanpa memanggil server', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1100 })
  const keApi: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/api/')) keApi.push(r.url())
  })
  await page.goto('./')
  const panduan = page.getByRole('region', { name: 'Simulasi, tanpa server' }).getByRole('status').first()
  const hp = page.getByRole('region', { name: 'HP pelanggan' })
  const kartu = (kursi: number) => page.locator('.kartu').filter({ hasText: `Kursi ${kursi}` })
  await expect(panduan).toHaveText('Coba di sini. Tarik karcis di HP.')

  await tarikMouse(hp.getByRole('button', { name: 'Tarik karcis' }), 80)
  await expect(hp.getByRole('heading', { name: '3 orang lagi' })).toBeVisible()
  await expect(hp.getByText('kira-kira 50 menit')).toBeVisible()
  await expect(panduan).toHaveText('Sekarang Anda tukang cukurnya. Tekan Panggil.')

  await kursiSimulasi(page, 2).click()
  for (const kursi of [1, 2]) {
    await expect(kursiSimulasi(page, kursi)).toHaveText('Selesai')
    await ketuk(kursiSimulasi(page, kursi))
    await expect(kursiSimulasi(page, kursi)).toHaveText(/^Panggil A-/)
    await ketuk(kursiSimulasi(page, kursi))
  }
  await expect(hp.getByRole('heading', { name: 'Anda berikutnya' })).toBeVisible()
  await ketuk(kursiSimulasi(page, 1))
  await expect(kursiSimulasi(page, 1)).toHaveText('Panggil A-015')
  await expect.poll(() => kuning(kartu(2))).toBe(true) // panggilan sebelumnya, A-014
  expect(await kuning(hp)).toBe(false)

  await ketuk(kursiSimulasi(page, 1))
  await expect(hp.getByRole('heading', { name: 'Giliran Anda, Kursi 1' })).toBeVisible()
  await expect(panduan).toHaveText('HP dan TV berubah bersamaan. Tekan Selesai di kursi 1.')
  await expect.poll(() => kuning(hp)).toBe(true)
  await expect.poll(() => kuning(kartu(1))).toBe(true)
  await expect.poll(() => kuning(kartu(2))).toBe(false)

  await ketuk(kursiSimulasi(page, 1))
  await expect(panduan).toHaveText('Selesai. Tekan Ulangi untuk mencoba lagi.')
  await page.getByRole('button', { name: 'Ulangi' }).click()
  await expect(hp.getByRole('button', { name: 'Tarik karcis' })).toBeEnabled()
  await expect(panduan).toHaveText('Coba di sini. Tarik karcis di HP.')
  expect(keApi).toEqual([])
})

test('beranda: ketuk ganda "Selesai" tidak memanggil, ketukan berikutnya memanggil', async ({ page }) => {
  await page.goto('./')
  const tombol = kursiSimulasi(page, 1)
  const titik = await tengah(tombol)
  // Dikirim dari dalam halaman, supaya jaraknya tidak bergantung pada kecepatan mesin.
  await tombol.evaluate((e: HTMLElement) => {
    e.click()
    setTimeout(() => e.click(), 200)
  })
  await expect(tombol).toHaveText('Panggil A-012')
  await tungguTombolSiap(page)
  await expect(tombol).toHaveText('Panggil A-012')
  await page.mouse.click(...titik)
  await expect(tombol).toHaveText('Selesai')
})

test('beranda: "Ulangi" selagi karcis lepas membatalkan pengambilannya', async ({ page }) => {
  await page.goto('./')
  const karcis = page.getByRole('button', { name: 'Tarik karcis' })
  await karcis.evaluate((e: HTMLElement) => {
    const ulangi = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Ulangi')!
    e.click()
    setTimeout(() => ulangi.click(), 100) // karcis baru diambil setelah 260 ms
  })
  await tungguTombolSiap(page)
  await expect(karcis).toBeEnabled()
  await expect(page.getByText('Coba di sini. Tarik karcis di HP.')).toBeVisible()
  await karcis.click()
  await expect(page.getByRole('heading', { name: '3 orang lagi' })).toBeVisible()
})

for (const [width, height] of [[320, 640], [375, 667], [375, 812]]) {
  test(`beranda ${width}x${height}: panduan menempel selama panggung terlihat, dan tidak menutupi fokus`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('./')
    const pandu = page.locator('.pandu')
    const atas = async (e: Locator) => (await e.boundingBox())!.y
    await page.getByRole('button', { name: 'Tarik karcis' }).press('Enter')
    await expect(page.getByRole('heading', { name: '3 orang lagi' })).toBeFocused()
    await page.locator('#panel-tukang').evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 200))
    expect(await atas(pandu)).toBe(0)
    await ketuk(kursiSimulasi(page, 2))
    await expect(pandu.getByRole('status')).toHaveText('Kedua kursi terisi. Tekan Selesai.')
    await expect(pandu.getByRole('status')).toBeInViewport({ ratio: 1 })

    // Layar dipendekkan supaya tombolnya bisa digulir tepat ke balik panduan, lalu difokus lewat papan ketik.
    await page.setViewportSize({ width, height: 320 })
    await page.getByRole('link', { name: 'Lihat kode sumbernya di GitHub' }).focus()
    await kursiSimulasi(page, 1).evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 2))
    expect(await atas(kursiSimulasi(page, 1))).toBeCloseTo(2, 0)
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(kursiSimulasi(page, 1)).toBeFocused()
    const { y, height: tinggi } = (await pandu.boundingBox())!
    expect(await atas(kursiSimulasi(page, 1))).toBeGreaterThanOrEqual(y + tinggi)

    await page.setViewportSize({ width, height: 200 }) // cukup pendek untuk melewati panggung
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await expect(page.locator('.panggung')).not.toBeInViewport()
    await expect(pandu).not.toBeInViewport()
  })
}

test('beranda di HP: papan ketik, fokus tidak hilang, dan panel yang naik tidak menggeser nomornya', async ({ page }) => {
  await catatLuncuran(page)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('./')
  await page.getByRole('button', { name: 'Tarik karcis' }).press('Enter')
  await expect(page.getByRole('heading', { name: '3 orang lagi' })).toBeFocused()
  expect(await luncuran(page)).toEqual(['15 translateY(8px)']) // hanya nomor baru di daftar tunggu

  await tungguTombolSiap(page)
  await page.keyboard.press('Tab')
  await expect(kursiSimulasi(page, 1)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(kursiSimulasi(page, 1)).toHaveText('Panggil A-012')
  await tungguTombolSiap(page)
  await page.keyboard.press('Space')
  await expect(kursiSimulasi(page, 1)).toHaveText('Selesai')
  await expect(kursiSimulasi(page, 1)).toBeFocused()
})

test('beranda, gerak minimal: tidak ada animasi saat simulasi dimainkan', async ({ browser }) => {
  const konteks = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await konteks.newPage()
  await page.goto('./')
  await catatAnimasi(page)
  await page.getByRole('button', { name: 'Tarik karcis' }).click()
  await expect(page.getByRole('heading', { name: '3 orang lagi' })).toBeVisible()
  await ketuk(kursiSimulasi(page, 2))
  await expect(page.getByRole('heading', { name: '2 orang lagi' })).toBeVisible()
  await page.waitForTimeout(300)
  expect(await animasiTerbanyak(page)).toBe(0)
})
