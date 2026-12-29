# PWA Offline-First — Relevamiento Pericial Mecánico (San Luis 259 · Expte. 4528/26)

Aplicación Web Progresiva (PWA) **Offline-First** construida a partir de `Relevamiento_Pericial_-_San_Luis_259_(5_Hojas).html` (que se mantiene intacto como respaldo de referencia).

- **Frontend:** HTML / CSS / JS modular con **Vite** (`base: './'` compatible con cualquier subruta de GitHub Pages).
- **Persistencia local:** **IndexedDB** mediante **Dexie.js** (guardado automático en cada cambio y soporte para múltiples fotografías comprimidas como `Blob`).
- **Compresión de imágenes en cliente:** **Canvas API** (máx. `1600 px` de lado mayor, JPEG calidad `0.8`).
- **Offline real:** `manifest.json` + Service Worker autogenerado en cada `npm run build` (`dist/sw.js`) con precaché de toda la interfaz.
- **Backend:** **Google Apps Script** (`backend-gas/Code.gs`) con escritura automática en **Google Sheets** y almacenamiento en **Google Drive**.

---

## Estructura del proyecto

```text
├── backend-gas/
│   └── Code.gs                  # Script listo para copiar en Google Apps Script
├── public/
│   ├── icons/                   # icon-192.png, icon-512.png, icon.svg
│   ├── manifest.json            # Metadatos PWA (standalone, portrait)
│   └── sw.js                    # Stub para modo dev
├── src/
│   ├── data/catalog.js          # Sectores A–F + Adicional, 26 equipos, cláusulas y opciones
│   ├── db/database.js           # Esquema Dexie.js (IndexedDB)
│   ├── services/syncService.js  # Sincronización CORS-safe en lotes hacia GAS
│   ├── utils/imageCompressor.js # Compresión Canvas API y base64
│   ├── utils/reportGenerator.js # Reportes .TXT, .HTML/PDF, .CSV, .JSON
│   ├── main.js                  # Lógica de las 5 hojas, galería y eventos
│   └── styles.css               # Diseño Handbook optimizado para móvil
├── .github/workflows/deploy.yml # Despliegue automático a GitHub Pages
├── index.html
├── vite.config.js
└── Relevamiento_Pericial_-_San_Luis_259_(5_Hojas).html # Original de referencia
```

---

## Paso 1: Configurar el Backend (Google Sheets + Drive + Apps Script)

1. Ingrese a [Google Sheets](https://sheets.google.com) y cree una hoja de cálculo nueva (ej. `Base_Datos_Peritajes_SanLuis259`).
   *(Opcional: también puede crear un proyecto directo en [script.google.com](https://script.google.com); si `CONFIG.SPREADSHEET_ID` queda vacío, el script creará la planilla automáticamente.)*
2. En la hoja de cálculo, vaya a **Extensiones → Apps Script**.
3. Borre el contenido de ejemplo y pegue todo el contenido de **`backend-gas/Code.gs`**.
4. En la parte superior de `Code.gs`, modifique:
   ```javascript
   SHARED_TOKEN: 'PONGA_AQUI_UNA_CLAVE_SECRETA_SEGURA',
   ```
5. Guarde el proyecto (`Ctrl + S`).
6. Haga clic en **Implementar → Nueva implementación**:
   - Tipo: **Aplicación web**
   - Descripción: `API Peritaje SL259 v1`
   - **Ejecutar como:** `Yo` (su cuenta de Google)
   - **Quién tiene acceso:** `Cualquier persona`
7. Presione **Implementar**, autorice los permisos de Google Sheets y Google Drive cuando lo solicite y **copie la URL del Web App** (termina en `/exec`).

Al sincronizar por primera vez, el script creará automáticamente:
- Carpeta en Drive: `Peritajes_SanLuis259/YYYY-MM-DD_REL-.../` con subcarpeta `Fotos/` (archivos `.jpg`), copia del reporte `.html` y respaldo `.json`.
- Tres pestañas en Google Sheets:
  - `Relevamientos`
  - `Equipos`
  - `Fotos_y_Referencias`

> **Nota CORS:** El frontend envía las peticiones `POST` con `Content-Type: text/plain;charset=utf-8` y `redirect: "follow"` para evitar el error de *preflight* `OPTIONS` de Google Apps Script.

---

## Paso 2: Publicar el Frontend en GitHub Pages

1. Cree un repositorio nuevo en GitHub (por ejemplo `peritaje-san-luis-259`).
2. Suba todos los archivos de esta carpeta a la rama `main`:
   ```bash
   git init
   git add .
   git commit -m "PWA Offline-First Relevamiento San Luis 259"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/peritaje-san-luis-259.git
   git push -u origin main
   ```
3. En GitHub, abra **Settings → Pages**:
   - En **Build and deployment → Source**, seleccione **GitHub Actions**.
4. El workflow `.github/workflows/deploy.yml` compilará `dist/` y publicará la PWA en:
   `https://TU_USUARIO.github.io/peritaje-san-luis-259/`

*(También puede probar localmente con `npm install`, `npm run build` y `npm run preview`.)*

---

## Paso 3: Conectar e Instalar la PWA en el Celular

1. Abra la URL de GitHub Pages en **Chrome (Android)** o **Safari (iPhone)** **con conexión a internet la primera vez** (para que el Service Worker guarde toda la app en caché).
2. Vaya a la **Hoja 5 → Sincronización con Google Drive y Sheets**:
   - Pegue la **URL del Web App (`/exec`)**.
   - Ingrese el mismo **`SHARED_TOKEN`** que puso en `Code.gs`.
   - Presione **Guardar configuración** y luego **Probar conexión**.
3. Instale la app en la pantalla de inicio:
   - **Android / Chrome:** menú `⋮` → **Instalar aplicación** / **Agregar a pantalla de inicio**.
   - **iOS / Safari:** botón compartir → **Agregar a inicio**.
4. Antes de entrar al galpón cerrado, pruebe abrirla en **Modo Avión**: la barra superior debe indicar **`Offline (Guardado local)`** y todas las hojas, equipos y fotos funcionarán sin internet.
