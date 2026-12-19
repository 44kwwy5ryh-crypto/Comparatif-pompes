import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` : build PWA classique (dist/) ; `npm run build:single` : un seul fichier HTML autonome (dist-single/).
export default defineConfig(({ mode }) => ({
  plugins: mode === 'single' ? [react(), viteSingleFile()] : [react()],
  base: './',
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
  define: { __SINGLE_FILE__: JSON.stringify(mode === 'single') },
  test: { environment: 'node' },
}));
