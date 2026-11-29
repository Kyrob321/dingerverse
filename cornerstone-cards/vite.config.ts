import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { target: 'es2020', assetsInlineLimit: 100000000, chunkSizeWarningLimit: 4000 },
  test: { include: ['tests/**/*.test.ts'], exclude: ['tests/**/*.balance.test.ts'], environment: 'node' },
} as any);
