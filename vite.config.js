import { defineConfig } from 'vite';
import fs from 'node:fs';

// canal de diagnóstico: o jogo manda erros do navegador para o servidor,
// que grava em .vite-errors.log (útil quando não há acesso ao console).
function errorSink() {
  return {
    name: 'bounce-error-sink',
    configureServer(server) {
      server.middlewares.use('/__log', (req, res) => {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            fs.appendFileSync('.vite-errors.log', `${new Date().toISOString()} ${body}\n`);
          } catch {}
          res.statusCode = 204;
          res.end();
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [errorSink()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: false,
    allowedHosts: true,
    hmr: { clientPort: 443, protocol: 'wss' },
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
  build: {
    chunkSizeWarningLimit: 1600,
  },
});
