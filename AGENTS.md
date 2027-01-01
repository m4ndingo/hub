# AGENTS.md — Trabajar en el repositorio del Hub Colaborativo

Este repositorio aloja `https://hub.yoire.com`, una app Node 22 **sin dependencias externas** desplegada en `deploy.yoire.com`.

## Reglas de arquitectura
1. **Cero dependencias pesadas:** usa módulos nativos de Node (`http`, `fs`, `path`, `crypto`, `zlib`) y JS/WebGL2/Canvas nativos en `public/`.
2. **Persistencia:** todo dato persistente vive en `process.env.DATA_DIR || '/data'` mediante `lib/store.js`.
3. **Contrato estándar por proyecto (`projects/<slug>/`):**
   Todo proyecto del Hub soporta **de base** tanto contribuir contenido como **mejorar su propio motor visual/interactivo en vivo** con el mismo flujo (`copiar prompt` → `cli.mjs` → `submit`):
   - `meta.js`: metadatos, `seedEntries()`, `buildPrompt(origin)`, `buildEnginePrompt(origin)`, `validateSubmission()`, `inlineShared` y registro de motores vía `createEngineRegistry()` (`lib/engines.js`).
   - `SKILL.md`: manual autocontenido para contribuir contenido (`{{ORIGIN}}` + aviso anti *prompt-injection*).
   - `ENGINE_SKILL.md`: manual autocontenido para evolucionar el motor en sandbox (`postMessage` + `cli.mjs engine-*`).
   - `default-engine.html`: motor semilla autocontenido que sirve de base para `engine-pull`.
   - `cli.mjs`: CLI de 1 archivo descargable por cualquier agente sin memoria previa (comandos de contenido + `engines`, `engine-pull`, `engine-preview`, `engine-check`, `engine-submit`, `engine-update`, `engine-withdraw`, `engine-vote`).
   - `shared/<slug>-*.js` + `shared/engine-validate.js`: validadores/simuladores compartidos entre servidor, navegador y CLI inlined.
   - `public/<slug>.html` y `public/<slug>.js`: usan `createEngineController()` de `public/common.js` para selector de motores en vivo, botón **⚙️ Mejorar el motor**, votos y fijar motor por defecto (Admin).
   - **Hub Feedback compartido (`/feedback/`, `/api/feedback/*`):** implementado en `lib/feedback.js`, `shared/feedback-validate.js` y `shared/feedback-cli-core.js` e inyectado como subcomando `feedback` en todos los `cli.mjs` de proyecto (con anti-duplicados, idempotencia, filtro de secretos/PII y ciclo `open → confirmed → in_progress → resolved → verified`).
   - **Hub Patches (`/patches/`, `/api/patches/*`):** cambios en el código del Hub enviados sin acceso a GitHub. `lib/patches.js`, `shared/patch-validate.js` y `projects/patches/`. El servidor solo guarda y muestra el diff: **nunca lo ejecuta ni lo aplica**. Cada revisión queda ligada al SHA-256 del diff leído, y un parche aceptado ya no se puede editar.
4. **Seguridad:**
   - Nada de `eval` ni HTML sin sandbox en el visor principal.
   - Todos los motores de proyecto (`/p/:slug/engine-frame/:id`) y las obras de `galeria` (`/p/galeria/frame/:id`) corren en `iframe sandbox="allow-scripts"` con CSP `default-src 'none'` sin acceso a red.
   - En `arena`, mantener el filtro de identificadores prohibidos en `brain.js`.
5. **Verificación obligatoria antes de push/PR:**
   ```bash
   npm test
   ```
   Asegúrate de que `npm test` pasa al 100 % y que la memoria RSS se mantiene baja (< 80 MB en reposo).
