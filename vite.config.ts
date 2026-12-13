import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Valores que inyecta la CLI de Tauri al correr `tauri dev` / `tauri build`.
const host = process.env.TAURI_DEV_HOST;
const debug = Boolean(process.env.TAURI_ENV_DEBUG);

export default defineConfig({
  plugins: [react()],

  // Tauri muestra sus propios errores de Rust; no limpiar la consola.
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    watch: { ignored: ['**/src-tauri/**', '**/tablerocad/**', '**/docs/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_*'],
  build: {
    // La app corre solo en WebView2 (Chromium siempre actualizado en Windows 10/11).
    target: 'chrome120',
    sourcemap: debug,
    // El bloque del editor 3D (three.js) ronda 1 MB; se carga en diferido y desde el disco local.
    chunkSizeWarningLimit: 1200,
  },

  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    environment: 'node',
  },
});
