import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig({
  // basicSsl: HTTPS local para que el celular pueda usar la cámara al probar en la red Wi-Fi
  plugins: [react(), tailwindcss(), basicSsl()],
  server: {
    port: 5173,
    host: true,
  },
  preview: {
    host: true,
  },
});
