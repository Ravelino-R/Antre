import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'uji',
  // Satu server dipakai bergantian, dan satu tes mematikannya.
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  globalSetup: './uji/siapkan.ts',
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.ANTRE_WEB, // diisi globalSetup, dibaca ulang oleh proses tes
    // Di komputer dipakai Chrome yang sudah terpasang; CI memakai Chromium.
    channel: process.env.CI ? undefined : 'chrome',
    trace: 'retain-on-failure',
  },
})
