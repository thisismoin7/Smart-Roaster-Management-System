import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In dev the API runs on :3001; in production the backend serves frontend/dist itself.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:3001' } },
});
