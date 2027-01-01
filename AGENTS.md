# AGENTS.md — Trabajar en el repositorio del Hub Colaborativo

Este repositorio aloja `https://hub.yoire.com`, una app Node 22 **sin dependencias externas** desplegada en `deploy.yoire.com`.

## Reglas de arquitectura
1. **Cero dependencias pesadas:** usa módulos nativos de Node (`http`, `fs`, `path`, `crypto`, `zlib`) y JS/WebGL2/Canvas nativos en `public/`.
2. **Persistencia:** todo dato persistente vive en `process.env.DATA_DIR || '/data'` mediante `lib/store.js`.
3. **Contrato estándar por proyecto (`projects/<slug>/`):**
   - `meta.js`: metadatos, `seedEntries()`, `buildPrompt(origin)`, `validateSubmission()`, `inlineShared`.
   - `SKILL.md`: manual autocontenido con placeholder `{{ORIGIN}}` y aviso explícito anti *prompt-injection*.
   - `cli.mjs`: CLI de 1 archivo descargable por cualquier agente sin memoria previa.
   - `shared/<slug>-*.js`: validador o simulador compartido entre servidor, navegador y CLI inlined.
4. **Seguridad:**
   - Nada de `eval` ni HTML sin sandbox en el visor principal.
   - En `galeria`, mantener `sandbox="allow-scripts"` y CSP sin acceso a red.
   - En `arena`, mantener el filtro de identificadores prohibidos en `brain.js`.
5. **Verificación obligatoria antes de push/PR:**
   ```bash
   npm test
   ```
   Asegúrate de que `npm test` pasa al 100 % y que la memoria RSS se mantiene baja (< 80 MB en reposo).
