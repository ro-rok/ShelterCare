import { defineConfig } from 'vite'

export default defineConfig({
  root: import.meta.dirname,
  css: { postcss: { plugins: [] } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
  },
  server: { port: 4174, strictPort: true },
  preview: { port: 4174, strictPort: true },
})
