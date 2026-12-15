/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const gateway = process.env.GATEWAY_URL ?? 'http://localhost:8787';

export default defineConfig({
  plugins: [react()],
  // Oxigraph loads its WebAssembly module from beside its own file; pre-bundling would move it.
  optimizeDeps: { exclude: ['oxigraph'] },
  // During development with a running gateway (VITE_GATEWAY=http), /api goes to it: on this machine, or at GATEWAY_URL, such
  // as another container in Docker Compose.
  // So does every world's own address, /worlds/<name>/api and /mcp (deployment.md, Worlds).
  server: { proxy: { '/api': gateway, '/mcp': gateway, '^/worlds/[^/]+/(api|mcp)': gateway } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
});
