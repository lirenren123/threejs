import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  base: './',
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  server: {
    port: 5173,
    open: true,
    proxy: {
      // /api/* 转发到阿里云服务器（跨域已在那边解决）
      '/api': {
        target: 'http://59.110.107.214:3777',
        changeOrigin: true,
      },
    },
  }
})
