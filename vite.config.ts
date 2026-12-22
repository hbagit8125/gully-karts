import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Shared links need a full address. Vercel says what it is; anywhere else, set VITE_SITE_URL.
const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
process.env.VITE_SITE_URL ??= vercel ? `https://${vercel}` : 'https://gully-karts.vercel.app';

export default defineConfig({
  plugins: [react()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
});
