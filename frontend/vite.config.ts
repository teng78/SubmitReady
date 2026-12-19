import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Avoid a first-use Vite dependency reload discarding the selected report.
  optimizeDeps: { include: ['@embedpdf/pdfium', 'fflate'] },
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  test: { environment: 'jsdom', setupFiles: './src/test/setup.ts', css: true },
})
