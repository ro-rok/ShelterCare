import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// `--mode hosted` builds into the working app's public folder, to be served at / and /demo.
export default defineConfig(({ mode }) => ({
  root: import.meta.dirname,
  base: mode === 'hosted' ? '/site-files/' : '/',
  // The demo shows the working app's screens, which import a few pure rules by this alias.
  resolve: { alias: { '@': fileURLToPath(new URL('..', import.meta.url)) } },
  css: { postcss: { plugins: [] } },
  build: {
    outDir: mode === 'hosted' ? '../public/site-files' : 'dist',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
    // Two pages: the website, and the demo of the app.
    rollupOptions: { input: { site: fileURLToPath(new URL('./index.html', import.meta.url)), app: fileURLToPath(new URL('./app/index.html', import.meta.url)) } },
  },
  server: { port: 4174, strictPort: true },
  preview: { port: 4174, strictPort: true },
}))
