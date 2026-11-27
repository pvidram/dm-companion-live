/// <reference types="vitest/config" />
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The API from `dotnet run --project src/DmCompanionLive.Api` (launchSettings: http://localhost:5198).
const api = process.env.API_URL ?? 'http://localhost:5198';
const proxied = ['/api', '/dev', '/hubs', '/health', '/openapi', '/signin-google'];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: {
    port: 5173,
    proxy: Object.fromEntries(proxied.map((prefix) => [prefix, { target: api, ws: prefix === '/hubs' }])),
  },
  build: {
    // Same origin in production: Kestrel serves the build from wwwroot (git-ignored).
    outDir: path.resolve(import.meta.dirname, '../src/DmCompanionLive.Api/wwwroot'),
    emptyOutDir: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
  },
});
