// `npm run lokal`: seluruh aplikasi di komputer ini, sampai Ctrl+C.
import { jalankanServer, siapkan } from './nyalakan.ts'

const aplikasi = await siapkan(5173)
const matikan = await jalankanServer(aplikasi).catch(async (e) => {
  await aplikasi.henti()
  throw e
})
console.log(`\nAntre berjalan di ${aplikasi.asal}/Antre/\nTekan Ctrl+C untuk berhenti.`)

process.once('SIGINT', async () => {
  await matikan()
  await aplikasi.henti()
  process.exit()
})
