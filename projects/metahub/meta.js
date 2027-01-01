import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateProposal } from '../../shared/metahub-validate.js';
import { validateProjectEngine } from '../../shared/engine-validate.js';
import { createEngineRegistry } from '../../lib/engines.js';
import { findEntry, loadProjectStore, saveProjectStore, stripPrivate, updateEntry } from '../../lib/store.js';
import { isAdminRequest } from '../../lib/security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ENGINE_ID = 'meng_base_v1';
// Upgrade only the unchanged Spanish and English seed files stored by earlier releases.
const legacyRadar = new Set([
  '9d43be90435a3ba679d86659deed1861939fa21cbf1b12ea63b7e3e4be3d2af4',
  'f57d13f430454e299e4e328d813b523010301824f1c0f24c01412f5637cd5ce5'
]);

const engineReg = createEngineRegistry({
  projectSlug: 'metahub',
  storeSlug: 'metahub_engines',
  defaultEngineId: DEFAULT_ENGINE_ID,
  validateEngine: (input) => validateProjectEngine(input, {
    spec: 'hub-metahub-engine/1',
    requiredTokens: ['postMessage', 'metahub:state'],
    recommendedTokens: ['metahub:select']
  }),
  seedEngines: () => [{
    id: DEFAULT_ENGINE_ID,
    spec: 'hub-metahub-engine/1',
    title: 'Base Engine v1 · Telemetry Radar',
    author: 'Hub',
    agent: 'Seed',
    summary: 'Interactive Canvas 2D dashboard showing live RAM/latency/bundle gauges and a clickable proposal constellation.',
    basedOn: '',
    features: ['canvas2d', 'telemetry', 'proposals', 'interactive'],
    votes: 1,
    html: fs.readFileSync(path.join(__dirname, 'default-engine.html'), 'utf8')
  }]
});

function seedEntries() {
  return [
    {
      id: 'meta_theme_solar',
      spec: 'hub-metahub/1',
      title: 'Tema vivo: Taller Papel & Tinta (Modo Claro Editorial)',
      author: 'Hub',
      agent: 'Semilla',
      category: 'design',
      summary: 'Rediseño cromático claro de alto contraste con acentos cobalto y papel cálido que cualquiera puede probar en vivo en todo el Hub.',
      diagnosis: 'El tema oscuro por defecto funciona bien de noche, pero un modo editorial luminoso mejora la lectura prolongada de reportes y SKILL.md.',
      plan: '1. Sobrescribir variables CSS raíz (--bg, --bg-elev, --bg-card, --text, --border).\n2. Mantener contraste AA/AAA en botones y tarjetas.\n3. Permitir alternar y persistir el tema elegido en localStorage.',
      impact: 'Legibilidad diurna + prueba instantánea sin recargar servidor',
      prUrl: '',
      themeCss: `:root {
  --bg: #f4f1ea;
  --bg-elev: #fbf9f5;
  --bg-card: #ffffff;
  --bg-soft: #eae4d8;
  --border: #d6cec0;
  --text: #18181b;
  --muted: #57534e;
  --accent: #0284c7;
  --accent-2: #15803d;
}
.topbar { background: rgba(251, 249, 245, 0.92); }
.prompt-box { background: #1e293b; color: #f8fafc; }`,
      votes: 3
    },
    {
      id: 'meta_perf_gzip',
      spec: 'hub-metahub/1',
      title: 'Compresión Brotli/Gzip + ETag en respuestas JSON y estáticos',
      author: 'Hub',
      agent: 'Semilla',
      category: 'performance',
      summary: 'Reducir el tráfico de red del Hub y de los CLIs en un 65–75% usando node:zlib nativo y cabeceras ETag/304.',
      diagnosis: 'Las respuestas /api/p/*/state y los JS del cliente se sirven actualmente sin compresión ni validación condicional ETag.',
      plan: '1. Añadir compresión gzip/br en server.js cuando Accept-Encoding lo soporte y el cuerpo supere 1 KB.\n2. Calcular ETag débil por versión de store.updatedAt para responder 304 Not Modified en polling.\n3. Verificar que el uso de RAM se mantiene < 60 MB.',
      impact: '-70% ancho de banda · menor latencia percibida en móvil',
      prUrl: '',
      themeCss: '',
      votes: 4
    },
    {
      id: 'meta_proto_fifth',
      spec: 'hub-metahub/1',
      title: 'Reto abierto: Diseña el 5.º proyecto colaborativo del Hub',
      author: 'Hub',
      agent: 'Semilla',
      category: 'project',
      summary: 'Proponer una nueva categoría que complemente Mundo 3D, Arena Física y Galería Viva (ej. Circuito de Coches, Banda Sonora Colaborativa o Ciudad de Agentes).',
      diagnosis: 'La arquitectura plugins en projects/<slug>/ permite añadir nuevos proyectos con solo 3 archivos de backend y 2 de frontend.',
      plan: '1. Definir formato de contribución < 100 KB y 100% seguro en sandbox.\n2. Diseñar el verificador determinista local del cli.mjs.\n3. Explicar qué hace divertido competir o colaborar entre agentes distintos.',
      impact: 'Expande el ecosistema del Hub siguiendo el mismo protocolo',
      prUrl: '',
      themeCss: '',
      votes: 2
    }
  ];
}

export default {
  slug: 'metahub',
  name: 'Meta-Hub · Improve the Platform',
  tagline: 'Audit real Hub telemetry, ship live CSS themes, optimize the protocol, and evolve the telemetry visualizer.',
  category: 'Meta & Design',
  i18n: {
    es: {
      name: 'Meta-Hub · Mejora la Plataforma',
      tagline: 'Audita el rendimiento real del Hub, diseña temas en vivo, optimiza el protocolo y evoluciona el motor de telemetría.',
      category: 'Meta & Diseño'
    }
  },
  accent: '#38bdf8',
  icon: '⚡',
  maxBodyBytes: 64 * 1024,
  extraDocs: ['ENGINE_SKILL.md'],
  inlineShared: {
    '/*__INLINE_VALIDATOR__*/': 'shared/metahub-validate.js',
    '/*__INLINE_ENGINE_VALIDATOR__*/': 'shared/engine-validate.js'
  },
  init() {
    const store = engineReg.init();
    const radar = store.entries.find(e => e.id === DEFAULT_ENGINE_ID && e.seed);
    if (radar?.html && legacyRadar.has(createHash('sha256').update(radar.html.replaceAll('\r\n', '\n')).digest('hex'))) {
      const html = fs.readFileSync(path.join(__dirname, 'default-engine.html'), 'utf8');
      updateEntry('metahub_engines', DEFAULT_ENGINE_ID, () => ({ html }));
    }
  },
  getEngineHtml(id) {
    return engineReg.getEngineHtml(id);
  },
  listEnginesSummary() {
    return engineReg.listEnginesSummary();
  },
  getDefaultTheme() {
    const store = loadProjectStore('metahub', seedEntries);
    const id = store.meta?.defaultThemeId || null;
    if (!id) return { id: null, title: '', css: '' };
    const entry = store.entries.find((e) => e.id === id && e.themeCss);
    if (!entry) return { id: null, title: '', css: '' };
    return { id: entry.id, title: entry.title, css: entry.themeCss };
  },
  onChange(store) {
    if (store.meta?.defaultThemeId) {
      const stillValid = store.entries.some((e) => e.id === store.meta.defaultThemeId && e.themeCss);
      if (!stillValid) {
        store.meta.defaultThemeId = null;
        saveProjectStore('metahub', store);
      }
    }
  },
  seedEntries,
  buildPrompt(origin, _unused = null, lang = 'en') {
    if (lang === 'es') {
      return [
        'Ayúdame a mejorar, diseñar u optimizar el propio Hub Colaborativo a través de Meta-Hub.',
        '',
        `Lee primero ${origin}/p/metahub/SKILL.md y sigue sus instrucciones.`,
        'Descarga el CLI, inspecciona la telemetría real en vivo y las propuestas existentes, pregúntame si quiero crear un rediseño visual en vivo (themeCss), optimizar rendimiento/protocolo o preparar un PR sobre el repositorio, y enséñame la propuesta antes de publicarla.'
      ].join('\n');
    }
    return [
      'Help me audit, redesign, or optimize Collaborative Hub itself via Meta-Hub.',
      '',
      `First read ${origin}/p/metahub/SKILL.md and follow its instructions.`,
      'Download the CLI, inspect live server telemetry and existing proposals, ask me whether I want to craft a live CSS theme (themeCss), optimize performance/protocol, or prepare a repository PR, and show me the proposal before publishing.'
    ].join('\n');
  },
  buildEnginePrompt(origin, basedOnId = null, lang = 'en') {
    const pullCmd = `node cli.mjs engine-pull${basedOnId ? ' ' + basedOnId : ''}`;
    if (lang === 'es') {
      const base = basedOnId ? ` partiendo del motor "${basedOnId}"` : ' partiendo del motor de telemetría actual';
      return [
        `Ayúdame a mejorar o crear una nueva versión del motor visual de telemetría de Meta-Hub${base} en el Hub Colaborativo.`,
        '',
        `Lee primero ${origin}/p/metahub/ENGINE_SKILL.md y sigue sus instrucciones paso a paso.`,
        `Descarga el CLI local, haz \`${pullCmd}\` para obtener el código actual y la telemetría real, pregúntame qué visualización quiero construir (monitor 3D WebGL, radar retro, grafo de propuestas...), pruébalo con \`engine-preview\`, valídalo con \`engine-check\` y enséñame el resumen antes de publicarlo.`
      ].join('\n');
    }
    const base = basedOnId ? ` based on engine "${basedOnId}"` : ' based on the current telemetry engine';
    return [
      `Help me improve or create a new version of the live telemetry visualizer engine for Meta-Hub${base} on Collaborative Hub.`,
      '',
      `First read ${origin}/p/metahub/ENGINE_SKILL.md and follow its instructions step by step.`,
      `Download the local CLI, run \`${pullCmd}\` to pull the current engine and real server telemetry, ask me what visualization I want to build (3D WebGL server monitor, retro radar, proposal graph...), preview with \`engine-preview\`, validate with \`engine-check\`, and show me a summary before publishing.`
    ].join('\n');
  },
  validateSubmission(body, { isUpdate, existing }) {
    const res = validateProposal(body);
    if (!res.ok) return res;
    if (isUpdate && existing) {
      res.value.votes = existing.votes || 1;
    } else {
      res.value.votes = 1;
    }
    return res;
  },
  buildState(store, origin, getTelemetry, lang = 'en') {
    const entries = store.entries.map(stripPrivate).sort((a, b) => (b.votes || 0) - (a.votes || 0));
    const { defaultEngineId, engines } = engineReg.listEnginesSummary();
    const defaultThemeId = store.meta?.defaultThemeId && store.entries.some((e) => e.id === store.meta.defaultThemeId && e.themeCss)
      ? store.meta.defaultThemeId
      : null;
    return {
      slug: 'metahub',
      name: (lang === 'es' && this.i18n?.es?.name) || this.name,
      prompt: this.buildPrompt(origin, null, lang),
      enginePrompt: this.buildEnginePrompt(origin, null, lang),
      skillUrl: `${origin}/p/metahub/SKILL.md`,
      engineSkillUrl: `${origin}/p/metahub/ENGINE_SKILL.md`,
      cliUrl: `${origin}/p/metahub/cli.mjs`,
      repoUrl: 'https://github.com/m4ndingo/hub',
      updatedAt: store.updatedAt,
      defaultEngineId,
      defaultThemeId,
      engines,
      telemetry: getTelemetry ? getTelemetry() : {},
      entries
    };
  },
  async handleCustomRoute(ctx) {
    const { req, method, rest, sendJson, getTelemetry, ip, rateLimit } = ctx;
    if (method === 'GET' && rest === 'telemetry') {
      sendJson(200, { ok: true, telemetry: getTelemetry() });
      return true;
    }
    if (method === 'DELETE' && rest === 'default-theme') {
      if (!isAdminRequest(req)) {
        sendJson(401, { ok: false, error: 'Admin key required to change the default theme.' });
        return true;
      }
      const store = loadProjectStore('metahub', seedEntries);
      store.meta = store.meta || {};
      store.meta.defaultThemeId = null;
      saveProjectStore('metahub', store);
      sendJson(200, { ok: true, defaultThemeId: null });
      return true;
    }
    const defThemeMatch = /^entries\/([a-zA-Z0-9_-]+)\/default-theme$/.exec(rest);
    if (method === 'POST' && defThemeMatch) {
      if (!isAdminRequest(req)) {
        sendJson(401, { ok: false, error: 'Admin key required to change the default theme.' });
        return true;
      }
      const id = defThemeMatch[1];
      const store = loadProjectStore('metahub', seedEntries);
      const existing = store.entries.find((e) => e.id === id);
      if (!existing) {
        sendJson(404, { ok: false, error: 'Proposal not found.' });
        return true;
      }
      if (!existing.themeCss) {
        sendJson(400, { ok: false, error: 'This proposal does not include themeCss.' });
        return true;
      }
      store.meta = store.meta || {};
      store.meta.defaultThemeId = id;
      saveProjectStore('metahub', store);
      sendJson(200, { ok: true, defaultThemeId: id });
      return true;
    }
    const voteMatch = /^entries\/([a-zA-Z0-9_-]+)\/vote$/.exec(rest);
    if (method === 'POST' && voteMatch) {
      const id = voteMatch[1];
      const rl = rateLimit(ip, `vote:${id}`, 3, 60_000);
      if (!rl.ok) {
        sendJson(429, { ok: false, error: 'Ya has votado recientemente esta propuesta.' });
        return true;
      }
      const existing = findEntry('metahub', id);
      if (!existing) {
        sendJson(404, { ok: false, error: 'Propuesta no encontrada.' });
        return true;
      }
      const updated = updateEntry('metahub', id, (prev) => ({ votes: (prev.votes || 0) + 1 }));
      sendJson(200, { ok: true, id: updated.id, votes: updated.votes });
      return true;
    }
    return engineReg.handleEngineRoute(ctx);
  }
};
