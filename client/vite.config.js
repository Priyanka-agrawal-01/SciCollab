import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    // The 3D library is large but only loaded with the session page
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // Keep the 3D library in its own file, loaded only with the session page. Code it shares with
        // the other pages (React, zustand, Vite's page loader) must be kept out of that file.
        manualChunks: (id) => {
          if (id.includes('vite/preload-helper')) return 'react';
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|zustand|use-sync-external-store)\//.test(id)) return 'react';
          if (/node_modules\/(three|three-stdlib|@react-three)\//.test(id)) return 'three';
        }
      }
    }
  }
});
