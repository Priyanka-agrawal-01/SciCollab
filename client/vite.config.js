import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'url';

export default defineConfig({
  plugins: [react()],
  define: {
    'import.meta.env.VITE_ON_VERCEL': JSON.stringify(!!process.env.VERCEL), // also true in `vercel dev`
    // Vercel refuses requests over 4.5 MB before they reach a server hosted there
    'import.meta.env.VITE_MAX_UPLOAD_MB': JSON.stringify(
      process.env.VITE_MAX_UPLOAD_MB || (process.env.VERCEL && !process.env.VITE_API_URL ? '4' : '100')
    )
  },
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
    // The 3D library is large but only loaded where something is shown in 3D
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // Two files for 3D: the library itself, also used by the home page, and the viewer parts that only
        // sessions need. Code shared with the other pages (React, zustand, Vite's page loader) must be
        // kept out of them.
        manualChunks: (id) => {
          if (id.includes('vite/preload-helper')) return 'react';
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|zustand|use-sync-external-store)\//.test(id)) return 'react';
          if (/node_modules\/three\//.test(id)) return 'three';
          if (/node_modules\/(three-stdlib|@react-three)\//.test(id)) return 'viewer';
        }
      }
    }
  }
});
