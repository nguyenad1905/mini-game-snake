import { defineConfig } from 'vitest/config';
import { jevApiPlugin } from './server/vitePlugin.ts';

export default defineConfig({
  plugins: [jevApiPlugin()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
