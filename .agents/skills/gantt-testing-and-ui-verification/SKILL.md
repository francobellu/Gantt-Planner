---
name: gantt-testing-and-ui-verification
description: >-
  Procedimiento exacto para escribir y ejecutar tests de lógica y UI (SSR) en
  tests/ganttEngine.test.mjs y verificar cambios visualmente en el navegador
  integrado de Gantt-Planner. Úsala al añadir tests, depurar fallos de npm test
  o realizar pruebas interactivas de UI.
---

# Testing y Verificación de UI en Gantt-Planner

## 1. Arquitectura de `tests/ganttEngine.test.mjs`
- Todo `npm test` ejecuta `node --test tests/ganttEngine.test.mjs`.
- El archivo compila `src/utils/ganttEngine.ts` en memoria con `esbuild` (`write: false`) y lo importa vía Data URL (`codeUrl`).
- **Regla clave**: No inventes helpers como `loadEngine()`. Usa las funciones ya desestructuradas al inicio del archivo o importa nuevos exports con `const { miFuncion } = await import(codeUrl);`.

## 2. Cómo añadir un test de UI (SSR)
1. Importa dinámicamente dentro del `test(...)`:
   ```js
   const fs = await import('node:fs/promises');
   const esbuild = await import('esbuild');
   const React = (await import('react')).default;
   const { renderToStaticMarkup } = await import('react-dom/server');
   const { pathToFileURL } = await import('node:url');
   ```
2. Compila el componente `.tsx` con `packages: 'external'`, `platform: 'node'`, `format: 'esm'` hacia un archivo temporal `.tmp_<nombre>.mjs` y bórralo siempre en `finally`.
3. Renderiza con `renderToStaticMarkup(React.createElement(...))` y valida `data-testid`, badges, textos y ausencia de truncamientos.

## 3. Verificación interactiva en navegador real (bajo demanda)
- `npm test` ejecuta tests de lógica y SSR (no Playwright ni navegador real).
- Para comprobar interacciones reales (arrastrar barras, activar Línea Base, inspeccionar capturas):
  1. Arranca el servidor local con `npm run dev` (`IsDaemon: true`, puerto `http://localhost:5173/`).
  2. Delega la navegación y capturas al subagente `browser` (`Model: "flash"`).
  3. Verifica capturas y orígenes contra `BROWSER_HOST_FACTS` antes de reportarlos.
