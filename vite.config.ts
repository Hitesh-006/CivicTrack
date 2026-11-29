import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { isSecretKey } from './src/lib/env.ts'

export default defineConfig(({ mode }) => {
  // Stop before a secret key can be bundled into browser code.
  const values = Object.values(loadEnv(mode, import.meta.dirname, 'VITE_'))
  if (values.some(isSecretKey)) {
    throw new Error('A Supabase secret/service-role key is set in a VITE_ variable. Remove it.')
  }

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': path.resolve(import.meta.dirname, './src') },
    },
  }
})
