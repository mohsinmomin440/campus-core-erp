import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    // Enable CSS code splitting for faster initial load
    cssCodeSplit: true,
    // Reduce chunk size warning limit to encourage smaller bundles
    chunkSizeWarningLimit: 500,
    // Enable minify options for smaller output
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          // Group vendor dependencies by functionality
          if (id.includes('react-router') || id.includes('react-dom') || id.includes(`${path.sep}react${path.sep}`)) {
            return 'vendor-react';
          }
          if (id.includes('@supabase')) return 'vendor-supabase';
          if (id.includes('recharts') || id.includes('d3-')) return 'vendor-charts';
          if (id.includes('framer-motion')) return 'vendor-motion';
          if (id.includes('@tanstack')) return 'vendor-tables';
          if (id.includes('jspdf')) return 'vendor-pdf';
          if (id.includes('exceljs')) return 'vendor-excel';
          // Common utilities
          if (id.includes('lucide-react') || id.includes('clsx') || id.includes('zod')) {
            return 'vendor-utils';
          }
        },
        // Optimize chunk naming
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name].[hash].[ext]',
      },
    },
    // Enable treeshaking for smaller bundles
    treeshake: true,
  },
  // Optimize for development
  server: {
    // Enable host for network access (useful for mobile testing)
    host: process.env.VITE_HOST === 'true',
    // Reduce memory pressure
    fs: {
      allow: ['..'],
    },
  },
  // Optimize dependencies
  optimizeDeps: {
    // Pre-bundle heavy dependencies
    include: ['@supabase/supabase-js', 'react-router-dom', 'recharts'],
  },
});
