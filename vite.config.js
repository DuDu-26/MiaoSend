import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    // 内网电脑的 WebView2 可能比较旧（例如 Win7 上最高只有 109），把 JS 语法降级，避免白屏
    target: ['es2020', 'chrome87', 'edge88'],
    cssTarget: ['chrome87', 'edge88'],
  },
});
