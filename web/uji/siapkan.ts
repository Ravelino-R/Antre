// globalSetup Playwright. Server Go dijalankan oleh tesnya sendiri, supaya bisa dimatikan.
import { siapkan } from './nyalakan.ts'

export default async function () {
  const { henti, ...aplikasi } = await siapkan()
  process.env.ANTRE_APLIKASI = JSON.stringify(aplikasi)
  process.env.ANTRE_WEB = `${aplikasi.asal}/Antre/`
  return henti
}
