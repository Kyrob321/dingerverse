import { defineConfig } from 'vite';
export default defineConfig({ test: { include: ['tests/**/*.balance.test.ts'], testTimeout: 1800000, hookTimeout: 1800000 } } as any);
