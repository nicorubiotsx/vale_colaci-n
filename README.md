# CeroVales Casino — Control QR en Tiempo Real (Edición 2026)

Sistema Web progresivo (**PWA**) diseñado para **eliminar al 100% la impresión diaria de vales de papel** en casino corporativo (*Oro Verde Packing*, *Oro Verde Fundo*, *Contratistas*, *Administración*, etc.).

## Stack y Buenas Prácticas (2026)

- **React 19 + Strict TypeScript** con arquitectura modular por dominios (`features/quotas`, `features/scanner`, `features/passes`, `features/reports`).
- **Custom React Hooks** desacoplados (`useQrCameraScanner` con aceleración GPU nativa `BarcodeDetector` + fallback `jsQR` y anti-rebote inteligente, `useScanSound` con `Web Audio API` sin latencia, `useCasinoSnapshot`, `useQuotaMutations`, `usePassMutations`).
- **TanStack Query v5** para sincronización reactiva de estado servidor y caché.
- **Tailwind CSS v4** (`@tailwindcss/vite`) sin archivos de configuración heredados.
- **Zod** para validación estricta de dominio y esquemas.
- **Lectura/Escritura Excel ESM pura (`read-excel-file/browser` + `write-excel-file/browser`)** sin dependencias Node heredadas.
- **Doble Motor de Persistencia en Tiempo Real (Clean Architecture Repository Pattern):**
  - **Modo Local Sync (Automático sin `.env`):** Funciona de inmediato usando `LocalStorage` + `BroadcastChannel` (si abres 2 pestañas, la oficina y el escáner sincronizan en vivo al instante).
  - **Modo Cloud Realtime (`Supabase PostgreSQL`):** Sincroniza por Internet entre el PC de la secretaria y el celular 4G/Wi-Fi del portero del casino en `< 1 segundo`, con bloqueo transaccional atómico `FOR UPDATE` (`consume_meal_atomic`) en SQL.

---

## Ejecución Rápida en Desarrollo

```powershell
npm install
npm run dev
```

Abre `http://localhost:5173` en tu navegador.
- En la pestaña **1. Excel Secretaria y Cupos**, puedes presionar **"Plantilla Excel Ejemplo"** y arrastrar ese archivo para probar la carga masiva.
- En la pestaña **2. Escáner Puerta Casino**, puedes usar tu cámara o abrir **"Simular Lectura QR"** para probar los **2 candados antifraude** (no-repetición diaria y tope de cupo por área) y la lectura de **QR de Cédula de Identidad Chilena**.

---

## Paso a Producción en Internet (Celular con Cámara HTTPS + Supabase Gratis)

> **Importante:** Android (Chrome) y iPhone (Safari) exigen conexión segura **`HTTPS`** para abrir la cámara en páginas web. Desplegar en **Vercel** o **Cloudflare Pages** te entrega `HTTPS` gratis automáticamente.

1. **Base de datos en Supabase (Gratis):**
   - Crea un proyecto gratuito en `supabase.com`.
   - Abre **SQL Editor**, pega todo el contenido de `supabase/schema.sql` y presiona **Run**.
   - Copia tu `Project URL` y `anon public key` desde *Project Settings -> API*.
2. **Variables de Entorno:**
   - Copia `.env.example` a `.env` (o configúralas en el panel de Vercel):
     ```env
     VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
     VITE_SUPABASE_ANON_KEY=tu-anon-key
     VITE_ADMIN_PIN=1234
     ```
3. **Despliegue en Vercel:**
   - Sube esta carpeta a GitHub e impórtala en Vercel (`npm run build`, carpeta de salida `dist`).
   - En el celular del portero del casino, abre `https://tu-dominio.vercel.app/?view=scanner` y selecciona **"Agregar a pantalla de inicio"** para dejarlo bloqueado en **Modo Portería**.
