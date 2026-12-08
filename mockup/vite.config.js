import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
// 仅用于出主界面方案图：npx vite --config mockup/vite.config.js
const FONT = process.env.MOCK_FONT || '/tmp/fonts/node_modules/@fontsource/noto-sans-sc';
export default defineConfig({
  root: path.resolve(__dirname), publicDir: path.resolve(__dirname, '../public'),
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@font': FONT } },
  server: { port: 5199, fs: { allow: [path.resolve(__dirname, '..'), FONT] } },
});
