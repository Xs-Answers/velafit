import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      // 开发时把 /api 代理到 Fastify，避免跨域；Capacitor 里用 VITE_API_BASE 指向局域网地址
      '/api': { target: 'http://127.0.0.1:8787', changeOrigin: true }
    }
  },
  build: { outDir: 'dist', sourcemap: true }
});
