import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    // Many Solana/wallet-adapter packages check for `global` or `process.env`
    'global': 'globalThis',
    'process.env': '{}',
  },
  resolve: {
    alias: {
      // Redirect Node.js built-ins to browser-safe polyfills
      buffer: 'buffer/',
      stream: 'stream-browserify',
      util: 'util/',
    },
  },
  optimizeDeps: {
    include: ['buffer', 'process'],
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:3001',
        ws: true,
        changeOrigin: true,
      },
    },
  },
})
