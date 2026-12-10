import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';
import jwt from 'jsonwebtoken';

const API_PORT = 54331;
const WEB_PORT = 4180;
const ANON_KEY = jwt.sign({ role: 'anon', iss: 'smartfood-local' }, process.env.JWT_SECRET || 'smartfood-local-dev-secret-not-for-production-0123456789');
// Neste ambiente o navegador do Playwright já vem instalado em outra versão; permite apontar o executável.
const candidates = [process.env.PW_EXECUTABLE_PATH, '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'].filter(Boolean) as string[];
const executablePath = candidates.find((p) => fs.existsSync(p));

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    locale: 'pt-BR',
    timezoneId: 'America/Fortaleza',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], ...(executablePath ? { launchOptions: { executablePath } } : {}) } }],
  webServer: [
    {
      command: `node scripts/local-api.mjs`,
      env: { PORT: String(API_PORT), DATABASE_URL: 'postgres://postgres@127.0.0.1:54322/smartfood_e2e' },
      url: `http://127.0.0.1:${API_PORT}/health`,
      reuseExistingServer: false,
    },
    {
      command: `npx vite build --outDir dist-e2e --emptyOutDir && npx vite preview --outDir dist-e2e --port ${WEB_PORT} --strictPort`,
      env: { VITE_SUPABASE_URL: `http://127.0.0.1:${API_PORT}`, VITE_SUPABASE_ANON_KEY: ANON_KEY },
      url: `http://127.0.0.1:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
