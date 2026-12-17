# Guardrails de Verificación e Invariantes de UI

## 1. Verificar antes de afirmar (Cero suposiciones)
- Antes de indicar dónde vive un control de la interfaz, qué valor por defecto tiene una opción (p. ej. módulos de backup JSON en `backupExportEngine.ts`) o qué cubren los tests automáticos, verifícalo directamente en el código fuente.
- Distingue siempre con precisión entre:
  - **Tests automáticos (`npm test`)**: pruebas de motor + UI SSR en Node.js (`tests/ganttEngine.test.mjs`).
  - **Pruebas en navegador real**: verificación visual/interactiva bajo demanda mediante el navegador integrado (no forman parte de `npm test`).
- Nunca afirmes poder ver o monitorear la pantalla del escritorio o el navegador externo del usuario; aclara que solo se inspecciona la instancia abierta en el navegador integrado.

## 2. Invariantes de Metadatos y Diff de Commits
- **Fecha de creación (`createdAt`)**: Todo proyecto, tarea o hito creado o duplicado debe registrar `createdAt` (ISO-8601). En importaciones (`importPreviewEngine.ts` y `mergeImportedGanttData`), se preserva `createdAt` si viene en el origen y se asigna la fecha de importación si falta. El **Inspector (Detalles)** debe mostrarla.
- **Tarjetas de diff en Commits (`CommitHistorySidebar.tsx`)**:
  - Los badges deben especificar el tipo de entidad (`Tarea creada`, `Proyecto creado`, `Hito creado`, etc.).
  - En elementos nuevos (`created`), mostrar `Campo: valor` sin flechas confusas `— →`.
  - No truncar rangos de fechas completos en las pastillas de cambios.
