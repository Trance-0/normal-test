import { defineConfig } from '@playwright/test'

const external = process.env.PLAYWRIGHT_BASE_URL
const baseURL = external || 'http://127.0.0.1:3426'
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL)) throw Error('Use a local test server.')

export default defineConfig({
  testDir:'./e2e',
  workers:process.env.CI ? 2 : 1,
  forbidOnly:!!process.env.CI,
  timeout:45000,
  expect:{timeout:7500},
  reporter:'list',
  use:{
    baseURL, browserName:'chromium', locale:'zh-CN',
    permissions:['clipboard-read','clipboard-write'],
    screenshot:'only-on-failure',
    trace:'retain-on-failure',
  },
  webServer:external ? undefined : {
    command:'npm run start -- --hostname 127.0.0.1 --port 3426',
    url:baseURL, timeout:60000, reuseExistingServer:false,
    env:{ DATABASE_URL:'', CRON_SECRET:'', NEXT_TELEMETRY_DISABLED:'1' }
  }
})
