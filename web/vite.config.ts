import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ command, mode }) => {
  // Situs yang terbit tanpa alamat server tidak bisa apa-apa, jadi build dihentikan.
  const alamat = loadEnv(mode, '.', 'VITE_').VITE_API?.trim().replace(/\/+$/, '')
  if (command === 'build' && !alamat) {
    throw new Error('VITE_API kosong. Isi dengan alamat server, misalnya VITE_API=https://contoh.up.railway.app')
  }
  return { base: '/Antre/', plugins: [react()] }
})
