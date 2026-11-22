import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const shared = { '@shared': resolve('src/shared') }

export default defineConfig({
  main: {
    resolve: { alias: shared },
    build: { rollupOptions: { external: ['ffmpeg-static', 'onnxruntime-node'] } }
  },
  preload: {
    resolve: { alias: shared }
  },
  renderer: {
    resolve: {
      alias: { ...shared, '@renderer': resolve('src/renderer/src') }
    },
    // cartoon.html is the hidden window that renders Motion kartun 3D frames.
    build: { rollupOptions: { input: { index: resolve('src/renderer/index.html'), cartoon: resolve('src/renderer/cartoon.html'), openmotion: resolve('src/renderer/openmotion.html') } } },
    plugins: [react(), tailwindcss()]
  }
})
