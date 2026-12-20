/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { polarCoat } from './src/build/polarCoat'
import { ogPages } from './src/build/ogPages'

export default defineConfig({
  // ogPages: per-game link preview pages dist/g/<slug>/index.html (feedback a454b089, sharing-links.md S7 as amended)
  plugins: [react(), polarCoat(), ogPages()],
  resolve: {
    dedupe: ['react', 'react-dom', 'react/jsx-runtime'],
  },
  // procedural-animals builds in module workers it creates itself (new URL('./worker.js', import.meta.url))
  worker: { format: 'es', plugins: () => [polarCoat()] },
  build: { target: 'es2022' },
  // menagerieLayout.test.ts reads this stylesheet raw; vitest blanks CSS it isn't told to process
  test: { setupFiles: ['src/perfScale.ts', 'src/simTests.ts'], css: { include: [/menagerie\.css/] } },
  optimizeDeps: {
    exclude: ['procedural-animals'],
    // Pre-bundle React and React Query so one copy is used (helps "invalid hook call" on some environments)
    include: ['react', 'react-dom', 'react/jsx-runtime', '@tanstack/react-query'],
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: process.env.BACKEND_URL || 'http://localhost:8000',
        changeOrigin: true,
      },
      '/ws': {
        target: process.env.BACKEND_URL || 'http://localhost:8000',
        ws: true,
      },
    },
  },
})
