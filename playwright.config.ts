import { defineConfig, devices } from '@playwright/test'

// A fake project: every request to it is answered inside the tests.
const baseEnv = {
  VITE_SUPABASE_URL: 'http://supabase.test',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_e2e',
  VITE_GEOAPIFY_API_KEY: 'e2e-geoapify-key',
}

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  use: { reducedMotion: 'reduce', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', testIgnore: 'captcha.spec.ts', use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:5199' } },
    // The security check is optional, so it is tested against a second server that has it switched on.
    { name: 'captcha', testMatch: 'captcha.spec.ts', use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:5198' } },
  ],
  webServer: [
    {
      command: 'npm run dev -- --port 5199 --strictPort --bypass-lock',
      url: 'http://localhost:5199',
      reuseExistingServer: false,
      env: baseEnv,
    },
    {
      command: 'npm run dev -- --port 5198 --strictPort --bypass-lock',
      url: 'http://localhost:5198',
      reuseExistingServer: false,
      env: { ...baseEnv, VITE_TURNSTILE_SITE_KEY: 'e2e-turnstile-site-key' },
    },
  ],
})
