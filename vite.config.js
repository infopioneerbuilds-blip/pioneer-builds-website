import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Two entry points: the public site and the /admin back office.
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        admin: resolve(__dirname, 'admin/index.html')
      }
    }
  }
});
