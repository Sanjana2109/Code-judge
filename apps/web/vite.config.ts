import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../..', 'API_');
  return {
    plugins: [react()],
    server: {
      host: '127.0.0.1',
      port: 5173,
      // The browser sees one origin, so we need no CORS setup.
      proxy: { '/api': `http://127.0.0.1:${env.API_PORT ?? 3000}` },
    },
  };
});
