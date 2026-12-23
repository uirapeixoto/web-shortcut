import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const backendPort = process.env.VITE_BACKEND_PORT || 8001

export default defineConfig({
  plugins: [vue()],
  server: {
    host: '0.0.0.0',
    port: Number(process.env.VITE_FRONTEND_PORT) || 5173,
    strictPort: false,
    proxy: {
      '/api': { target: `http://localhost:${backendPort}`, rewrite: p => p.replace(/^\/api/, '') }
    }
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          mermaid: ['mermaid'],
          marked: ['marked']
        }
      }
    },
    chunkSizeWarningLimit: 800
  }
})
