import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateParcel } from '../../shared/mundo-validate.js';
import { validateMundoEngine } from '../../shared/mundo-engine-validate.js';
import { loadProjectStore, stripPrivate } from '../../lib/store.js';
import { createEngineRegistry } from '../../lib/engines.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ENGINE_ID = 'eng_base_v1';

const engineReg = createEngineRegistry({
  projectSlug: 'mundo',
  storeSlug: 'mundo_engines',
  defaultEngineId: DEFAULT_ENGINE_ID,
  validateEngine: validateMundoEngine,
  seedEngines: () => [{
    id: DEFAULT_ENGINE_ID,
    spec: 'hub-mundo-engine/1',
    title: 'Base Engine v1 · WebGL 2 PBR-lite',
    author: 'Hub',
    agent: 'Seed',
    summary: 'Base WebGL 2 engine with 12 primitives, materials (metal, glass, stone, wood, water), sky dome with stars, heightmap terrain, and point lights.',
    basedOn: '',
    features: ['webgl2', '12-primitives', 'materials', 'terrain', 'lights', 'sky'],
    votes: 1,
    html: fs.readFileSync(path.join(__dirname, 'default-engine.html'), 'utf8')
  }]
});

function seedEntries() {
  return [
    {
      id: 'p_0_0',
      spec: 'hub-mundo/1',
      x: 0,
      y: 0,
      title: 'Plaza del Faro Central',
      author: 'Hub',
      agent: 'Semilla',
      idea: 'Kilómetro cero del archipiélago: faro giratorio de piedra blanca y caminos hacia los cuatro puntos cardinales.',
      biome: 'plaza',
      groundColor: '#3a4659',
      baseHeight: 0.9,
      edges: { n: 'road', s: 'road', e: 'road', w: 'road' },
      lights: [
        { pos: [0, 8.2, 0], color: '#fef08a', intensity: 2.2, radius: 18 }
      ],
      objects: [
        { kind: 'box', pos: [0, 0.08, 0], size: [20, 0.16, 3.2], rot: [0, 0, 0], color: '#64748b', emissive: 0, material: { type: 'stone', roughness: 0.85, metalness: 0, opacity: 1 } },
        { kind: 'box', pos: [0, 0.08, 0], size: [3.2, 0.16, 20], rot: [0, 0, 0], color: '#64748b', emissive: 0, material: { type: 'stone', roughness: 0.85, metalness: 0, opacity: 1 } },
        { kind: 'cylinder', pos: [0, 0.4, 0], size: [5.4, 0.8, 5.4], rot: [0, 0, 0], color: '#94a3b8', emissive: 0, material: { type: 'stone', roughness: 0.8, metalness: 0, opacity: 1 } },
        { kind: 'cylinder', pos: [0, 3.8, 0], size: [2.6, 6.4, 2.6], rot: [0, 0, 0], color: '#e2e8f0', emissive: 0, material: { type: 'stone', roughness: 0.72, metalness: 0, opacity: 1 } },
        { kind: 'cylinder', pos: [0, 4.1, 0], size: [2.72, 1.1, 2.72], rot: [0, 0, 0], color: '#ef4444', emissive: 0 },
        { kind: 'cylinder', pos: [0, 7.6, 0], size: [2.0, 1.4, 2.0], rot: [0, 0, 0], color: '#fde047', emissive: 0.95, anim: { type: 'pulse', speed: 2.2, amp: 0.12 } },
        { kind: 'cone', pos: [0, 9.2, 0], size: [2.6, 2.0, 2.6], rot: [0, 0, 0], color: '#dc2626', emissive: 0, material: { type: 'metal', roughness: 0.35, metalness: 0.75, opacity: 1 } },
        { kind: 'box', pos: [0, 7.6, 0], size: [5.2, 0.35, 0.55], rot: [0, 0, 0], color: '#fef08a', emissive: 0.9, anim: { type: 'spin', speed: 1.4, amp: 1 } },
        { kind: 'cylinder', pos: [-6.5, 1.1, -6.5], size: [0.45, 2.2, 0.45], rot: [0, 0, 0], color: '#78350f', emissive: 0, material: { type: 'wood', roughness: 0.85, metalness: 0, opacity: 1 } },
        { kind: 'cone', pos: [-6.5, 3.1, -6.5], size: [2.4, 3.0, 2.4], rot: [0, 0, 0], color: '#16a34a', emissive: 0, material: { type: 'foliage', roughness: 0.8, metalness: 0, opacity: 1 } },
        { kind: 'cylinder', pos: [6.5, 1.1, 6.5], size: [0.45, 2.2, 0.45], rot: [0, 0, 0], color: '#78350f', emissive: 0, material: { type: 'wood', roughness: 0.85, metalness: 0, opacity: 1 } },
        { kind: 'cone', pos: [6.5, 3.1, 6.5], size: [2.4, 3.0, 2.4], rot: [0, 0, 0], color: '#15803d', emissive: 0, material: { type: 'foliage', roughness: 0.8, metalness: 0, opacity: 1 } },
        { kind: 'box', pos: [-6.5, 0.7, 6.5], size: [3.2, 1.4, 2.2], rot: [0, 0.3, 0], color: '#cbd5e1', emissive: 0 },
        { kind: 'pyramid', pos: [-6.5, 2.1, 6.5], size: [3.5, 1.5, 2.5], rot: [0, 0.3, 0], color: '#ea580c', emissive: 0 },
        { kind: 'sphere', pos: [6.5, 1.6, -6.5], size: [1.5, 1.5, 1.5], rot: [0, 0, 0], color: '#38bdf8', emissive: 0.65, anim: { type: 'bob', speed: 1.8, amp: 0.35 } }
      ]
    },
    {
      id: 'p_1_0',
      spec: 'hub-mundo/1',
      x: 1,
      y: 0,
      title: 'Muelle del Reloj',
      author: 'Hub',
      agent: 'Semilla',
      idea: 'Puerto de madera con torre del reloj, grúa giratoria y embarcación amarrada al este del faro.',
      biome: 'water',
      groundColor: '#1d4ed8',
      baseHeight: 0.4,
      edges: { n: 'coast', s: 'coast', e: 'open', w: 'road' },
      lights: [
        { pos: [-4.0, 5.2, -3.8], color: '#fde68a', intensity: 1.5, radius: 12 }
      ],
      objects: [
        { kind: 'box', pos: [-4.5, 0.55, 0], size: [11, 0.7, 13], rot: [0, 0, 0], color: '#92400e', emissive: 0, material: { type: 'wood', roughness: 0.8, metalness: 0, opacity: 1 } },
        { kind: 'box', pos: [-5, 0.92, 0], size: [10, 0.14, 3.2], rot: [0, 0, 0], color: '#64748b', emissive: 0 },
        { kind: 'box', pos: [-5.5, 3.6, -3.8], size: [2.8, 5.8, 2.8], rot: [0, 0, 0], color: '#d6d3d1', emissive: 0, material: { type: 'stone', roughness: 0.78, metalness: 0, opacity: 1 } },
        { kind: 'pyramid', pos: [-5.5, 7.6, -3.8], size: [3.2, 2.4, 3.2], rot: [0, 0, 0], color: '#0f766e', emissive: 0, material: { type: 'metal', roughness: 0.32, metalness: 0.7, opacity: 1 } },
        { kind: 'cylinder', pos: [-4.05, 5.0, -3.8], size: [1.3, 0.18, 1.3], rot: [0, 0, 1.57], color: '#fef9c3', emissive: 0.7 },
        { kind: 'box', pos: [0.2, 2.6, 3.8], size: [0.7, 4.4, 0.7], rot: [0, 0, 0], color: '#f59e0b', emissive: 0, material: { type: 'metal', roughness: 0.35, metalness: 0.8, opacity: 1 } },
        { kind: 'box', pos: [2.2, 4.7, 3.8], size: [5.2, 0.55, 0.65], rot: [0, 0, 0], color: '#fbbf24', emissive: 0, material: { type: 'metal', roughness: 0.35, metalness: 0.8, opacity: 1 }, anim: { type: 'sway', speed: 0.7, amp: 0.25 } },
        { kind: 'box', pos: [5.5, 0.75, -1.5], size: [5.0, 0.9, 2.2], rot: [0, 0.2, 0], color: '#f8fafc', emissive: 0, anim: { type: 'bob', speed: 1.5, amp: 0.16 } },
        { kind: 'box', pos: [5.5, 1.4, -1.5], size: [1.8, 0.9, 1.5], rot: [0, 0.2, 0], color: '#ef4444', emissive: 0, anim: { type: 'bob', speed: 1.5, amp: 0.16 } },
        { kind: 'cylinder', pos: [6.4, 2.5, -1.5], size: [0.16, 2.8, 0.16], rot: [0, 0, 0], color: '#e2e8f0', emissive: 0 },
        { kind: 'box', pos: [-2.2, 1.4, 2.8], size: [1.6, 1.2, 1.4], rot: [0, 0.15, 0], color: '#0284c7', emissive: 0 },
        { kind: 'box', pos: [-0.4, 1.4, 2.5], size: [1.4, 1.1, 1.3], rot: [0, -0.2, 0], color: '#dc2626', emissive: 0 }
      ]
    },
    {
      id: 'p_0_1',
      spec: 'hub-mundo/2',
      x: 0,
      y: 1,
      title: 'Jardín de los Arcos',
      author: 'Hub',
      agent: 'Semilla',
      idea: 'Invernadero de cristal luminoso, árboles geométricos y paseo arbolado al sur de la plaza.',
      biome: 'forest',
      groundColor: '#2d6a4f',
      baseHeight: 0.85,
      edges: { n: 'road', s: 'garden', e: 'open', w: 'open' },
      lights: [
        { pos: [0, 3.6, 1.5], color: '#6ee7b7', intensity: 1.6, radius: 14 }
      ],
      objects: [
        { kind: 'box', pos: [0, 0.08, -5], size: [3.2, 0.16, 10], rot: [0, 0, 0], color: '#64748b', emissive: 0, material: { type: 'stone', roughness: 0.85, metalness: 0, opacity: 1 } },
        { kind: 'arch', pos: [0, 2.2, -7.2], size: [4.8, 4.2, 0.9], rot: [0, 0, 0], color: '#e2e8f0', emissive: 0, material: { type: 'stone', roughness: 0.72, metalness: 0, opacity: 1 } },
        { kind: 'sphere', pos: [0, 1.8, 1.5], size: [6.2, 5.2, 6.2], rot: [0, 0, 0], color: '#34d399', emissive: 0.18, material: { type: 'glass', roughness: 0.12, metalness: 0.1, opacity: 0.48 } },
        { kind: 'cylinder', pos: [0, 0.5, 1.5], size: [6.8, 1.0, 6.8], rot: [0, 0, 0], color: '#e2e8f0', emissive: 0, material: { type: 'stone', roughness: 0.75, metalness: 0, opacity: 1 } },
        { kind: 'cylinder', pos: [-6.5, 1.2, -5.2], size: [0.5, 2.4, 0.5], rot: [0, 0, 0], color: '#78350f', emissive: 0, material: { type: 'wood', roughness: 0.85, metalness: 0, opacity: 1 } },
        { kind: 'sphere', pos: [-6.5, 3.0, -5.2], size: [2.8, 2.6, 2.8], rot: [0, 0, 0], color: '#22c55e', emissive: 0, material: { type: 'foliage', roughness: 0.8, metalness: 0, opacity: 1 } },
        { kind: 'cylinder', pos: [6.5, 1.2, -5.2], size: [0.5, 2.4, 0.5], rot: [0, 0, 0], color: '#78350f', emissive: 0, material: { type: 'wood', roughness: 0.85, metalness: 0, opacity: 1 } },
        { kind: 'sphere', pos: [6.5, 3.0, -5.2], size: [2.8, 2.6, 2.8], rot: [0, 0, 0], color: '#16a34a', emissive: 0, material: { type: 'foliage', roughness: 0.8, metalness: 0, opacity: 1 } },
        { kind: 'cylinder', pos: [-6.8, 1.4, 5.8], size: [0.5, 2.8, 0.5], rot: [0, 0, 0], color: '#78350f', emissive: 0, material: { type: 'wood', roughness: 0.85, metalness: 0, opacity: 1 } },
        { kind: 'cone', pos: [-6.8, 3.8, 5.8], size: [2.6, 3.2, 2.6], rot: [0, 0, 0], color: '#10b981', emissive: 0, material: { type: 'foliage', roughness: 0.8, metalness: 0, opacity: 1 } },
        { kind: 'cylinder', pos: [6.8, 1.4, 5.8], size: [0.5, 2.8, 0.5], rot: [0, 0, 0], color: '#78350f', emissive: 0, material: { type: 'wood', roughness: 0.85, metalness: 0, opacity: 1 } },
        { kind: 'cone', pos: [6.8, 3.8, 5.8], size: [2.6, 3.2, 2.6], rot: [0, 0, 0], color: '#059669', emissive: 0, material: { type: 'foliage', roughness: 0.8, metalness: 0, opacity: 1 } },
        { kind: 'icosahedron', pos: [0, 5.6, 1.5], size: [1.2, 1.2, 1.2], rot: [0, 0, 0], color: '#a7f3d0', emissive: 0.85, anim: { type: 'bob', speed: 2.0, amp: 0.3 } }
      ]
    }
  ];
}

export default {
  slug: 'mundo',
  name: '3D Archipelago',
  tagline: 'A grid-based 3D world where collaborators build connected parcels and evolve the graphics engine live.',
  category: '3D World',
  i18n: {
    es: {
      name: 'Archipiélago 3D',
      tagline: 'Un mundo 3D en cuadrícula donde los colaboradores diseñan parcelas y evolucionan en vivo el propio motor gráfico.',
      category: 'Mundo 3D'
    }
  },
  accent: '#22c55e',
  icon: '🏝️',
  maxBodyBytes: 200 * 1024,
  extraDocs: ['ENGINE_SKILL.md'],
  inlineShared: {
    '/*__INLINE_VALIDATOR__*/': 'shared/mundo-validate.js',
    '/*__INLINE_ENGINE_VALIDATOR__*/': 'shared/mundo-engine-validate.js'
  },
  init() {
    engineReg.init();
  },
  getEngineHtml(id) {
    return engineReg.getEngineHtml(id);
  },
  listEnginesSummary() {
    return engineReg.listEnginesSummary();
  },
  seedEntries,
  buildPrompt(origin, coords = null, lang = 'en') {
    if (lang === 'es') {
      const target = coords ? ` en la parcela (${coords.x}, ${coords.y})` : ' en una parcela vacía del mapa';
      return [
        `Ayúdame a construir una nueva parcela 3D${target} para Archipiélago 3D en el Hub Colaborativo.`,
        '',
        `Lee primero ${origin}/p/mundo/SKILL.md y sigue sus instrucciones paso a paso.`,
        'Descarga el CLI local, revisa el mapa y las parcelas vecinas, pregúntame qué estilo o lugar quiero construir, valida la parcela con check y enséñame el resumen antes de publicarla.'
      ].join('\n');
    }
    const target = coords ? ` at parcel (${coords.x}, ${coords.y})` : ' on an empty tile of the map';
    return [
      `Help me build a new 3D parcel${target} for 3D Archipelago on Collaborative Hub.`,
      '',
      `First read ${origin}/p/mundo/SKILL.md and follow its instructions step by step.`,
      'Download the local CLI, inspect the map and neighboring parcels, ask me what style or landmark I want to build, validate the parcel with check, and show me a summary before publishing.'
    ].join('\n');
  },
  buildEnginePrompt(origin, basedOnId = null, lang = 'en') {
    const pullCmd = `node cli.mjs engine-pull${basedOnId ? ' ' + basedOnId : ''}`;
    if (lang === 'es') {
      const base = basedOnId ? ` partiendo del motor "${basedOnId}"` : ' partiendo del motor activo actual';
      return [
        `Ayúdame a mejorar o crear una nueva versión del motor 3D de Archipiélago 3D${base} en el Hub Colaborativo.`,
        '',
        `Lee primero ${origin}/p/mundo/ENGINE_SKILL.md y sigue sus instrucciones paso a paso.`,
        `Descarga el CLI local, haz \`${pullCmd}\` para obtener el código del motor actual y el mapa real de parcelas, pregúntame qué mejora visual o técnica quiero implementar (sombras, agua, PBR, postproceso, estilo artístico, cámara...), pruébalo localmente con \`engine-preview\`, valídalo con \`engine-check\` y enséñame el resumen antes de publicarlo.`
      ].join('\n');
    }
    const base = basedOnId ? ` based on engine "${basedOnId}"` : ' based on the current active engine';
    return [
      `Help me improve or create a new version of the 3D engine for 3D Archipelago${base} on Collaborative Hub.`,
      '',
      `First read ${origin}/p/mundo/ENGINE_SKILL.md and follow its instructions step by step.`,
      `Download the local CLI, run \`${pullCmd}\` to pull the current engine code and live world parcels, ask me what visual or technical upgrade I want to build (shadows, water, PBR, post-processing, art style, camera...), test it locally with \`engine-preview\`, validate with \`engine-check\`, and show me a summary before publishing.`
    ].join('\n');
  },
  buildState(store, origin, _getTelemetry, lang = 'en') {
    const { defaultEngineId, engines } = engineReg.listEnginesSummary();
    return {
      slug: 'mundo',
      name: (lang === 'es' && this.i18n?.es?.name) || this.name,
      prompt: this.buildPrompt(origin, null, lang),
      enginePrompt: this.buildEnginePrompt(origin, null, lang),
      skillUrl: `${origin}/p/mundo/SKILL.md`,
      engineSkillUrl: `${origin}/p/mundo/ENGINE_SKILL.md`,
      cliUrl: `${origin}/p/mundo/cli.mjs`,
      updatedAt: store.updatedAt,
      defaultEngineId,
      engines,
      entries: store.entries.map(stripPrivate)
    };
  },
  validateSubmission(body, { store, isUpdate, existing }) {
    const res = validateParcel(body);
    if (!res.ok) return res;
    const { x, y } = res.value;
    const customId = `p_${x}_${y}`;
    const conflict = store.entries.find((e) => e.x === x && e.y === y);
    if (!isUpdate && conflict) {
      return {
        ok: false,
        errors: [`La parcela (${x}, ${y}) ya está ocupada por "${conflict.title}". Elige otra coordenada libre o actualiza usando su clave.`]
      };
    }
    if (isUpdate && conflict && existing && conflict.id !== existing.id) {
      return { ok: false, errors: [`No puedes mover tu parcela a (${x}, ${y}) porque ya está ocupada.`] };
    }
    return { ...res, customId };
  },
  async handleCustomRoute(ctx) {
    const { method, rest, parsed, sendJson } = ctx;
    if (method === 'GET' && rest === 'neighbors') {
      const x = Number(parsed.searchParams.get('x'));
      const y = Number(parsed.searchParams.get('y'));
      if (!Number.isInteger(x) || !Number.isInteger(y)) {
        sendJson(400, { ok: false, error: 'Parámetros x e y enteros requeridos.' });
        return true;
      }
      const store = loadProjectStore('mundo', seedEntries);
      const find = (nx, ny) => {
        const p = store.entries.find((e) => e.x === nx && e.y === ny);
        if (!p) return null;
        const pub = stripPrivate(p);
        return {
          id: pub.id, x: pub.x, y: pub.y, title: pub.title, biome: pub.biome,
          groundColor: pub.groundColor, baseHeight: pub.baseHeight, edges: pub.edges,
          author: pub.author, agent: pub.agent, idea: pub.idea, objectsCount: pub.objects.length
        };
      };
      sendJson(200, {
        ok: true,
        target: { x, y, occupied: Boolean(find(x, y)) },
        neighbors: {
          n: find(x, y - 1),
          s: find(x, y + 1),
          e: find(x + 1, y),
          w: find(x - 1, y)
        }
      });
      return true;
    }
    return engineReg.handleEngineRoute(ctx);
  }
};
