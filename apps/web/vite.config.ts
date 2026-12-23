import { resolve } from 'node:path'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Built (and previewed) for GitHub Pages at /site-reliability-academy/ by default; set BASE_PATH to
// host it anywhere else. The dev server stays at /.
//
// Two pages: index.html is the academy (landing, course map, lessons) and play.html is the
// feauxbernetes game, which keeps its own hash routes and save. See #43.
export default defineConfig(({ command, isPreview }) => ({
  root: import.meta.dirname,
  base:
    command === 'build' || isPreview
      ? (process.env.BASE_PATH ?? '/site-reliability-academy/')
      : '/',
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, '../../dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        academy: resolve(import.meta.dirname, 'index.html'),
        play: resolve(import.meta.dirname, 'play.html'),
      },
    },
  },
}))
