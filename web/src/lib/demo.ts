import { buatDemo } from './api.ts'
import { simpanKunciTukang } from './simpanan.ts'

/** Menunggu server bangun, lalu membuat demo. null kalau server tidak bangun. */
export async function bukaDemo(bangun: Promise<boolean>): Promise<string | null> {
  if (!(await bangun)) return null
  const { kunci, keadaan } = await buatDemo()
  simpanKunciTukang(keadaan.kode, kunci)
  return keadaan.kode
}
