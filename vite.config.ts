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
    // Shown on the status page, so people can tell which release they are using.
    define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
    build: {
      rolldownOptions: {
        output: {
          // Libraries change rarely, so browsers can keep them cached between releases.
          codeSplitting: {
            groups: [
              { name: 'supabase', test: /node_modules[\\/]@supabase/ },
              { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
            ],
          },
        },
      },
    },
    resolve: {
      alias: { '@': path.resolve(import.meta.dirname, './src') },
    },
  }
})
