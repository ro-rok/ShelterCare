import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  root: import.meta.dirname,
  // The demo shows the working app's screens, which import a few pure rules by this alias.
  resolve: { alias: { '@': fileURLToPath(new URL('..', import.meta.url)) } },
  css: { postcss: { plugins: [] } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
    // Two pages: the website, and the demo of the app.
    rollupOptions: { input: { site: fileURLToPath(new URL('./index.html', import.meta.url)), app: fileURLToPath(new URL('./app/index.html', import.meta.url)) } },
  },
  server: { port: 4174, strictPort: true },
  preview: { port: 4174, strictPort: true },
})
