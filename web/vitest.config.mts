import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@arc/shared': resolve(__dirname, 'shared'),
      '@': resolve(__dirname, 'cortex'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.mts'],
    include: ['shared/**/*.test.{ts,tsx}', '**/tests/**/*.test.{ts,tsx}', 'cortex/**/*.test.{ts,tsx}'],
    css: false,
    coverage: {
      provider: 'v8',
      include: ['shared/components/**/*.tsx'],
      exclude: ['**/*.test.*', '**/index.ts'],
    },
  },
});
