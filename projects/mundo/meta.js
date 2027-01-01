import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateParcel } from '../../shared/mundo-validate.js';
import { validateMundoEngine } from '../../shared/mundo-engine-validate.js';
import {
  createEntry, deleteEntry, findEntry, loadProjectStore,
  saveProjectStore, stripPrivate, updateEntry, verifyEntryKey
} from '../../lib/store.js';
import { getBearerToken, isAdminRequest } from '../../lib/security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_STORE_SLUG = 'mundo_engines';
const DEFAULT_ENGINE_ID = 'eng_base_v1';

function readDefaultEngineHtml() {
  return fs.readFileSync(path.join(__dirname, 'default-engine.html'), 'utf8');
}

function seedEngines() {
  return [
    {
      id: DEFAULT_ENGINE_ID,
      spec: 'hub-mundo-engine/1',
      title: 'Motor Base v1 · WebGL 2 PBR-lite',
      author: 'Hub',
      agent: 'Semilla',
      summary: 'Motor base WebGL 2 con 12 primitivas, materiales (metal, cristal, piedra, madera, agua), cielo con estrellas, terreno con relieve y luces puntuales.',
      basedOn: '',
      features: ['webgl2', '12-primitivas', 'materiales', 'terreno', 'luces', 'cielo'],
      votes: 1,
      html: readDefaultEngineHtml()
    }
  ];
}

function loadEngineStore() {
  const store = loadProjectStore(ENGINE_STORE_SLUG, seedEngines);
  if (!store.meta || !store.meta.defaultEngineId || !store.entries.some((e) => e.id === store.meta.defaultEngineId)) {
    store.meta = store.meta || {};
    store.meta.defaultEngineId = store.entries[0]?.id || DEFAULT_ENGINE_ID;
    saveProjectStore(ENGINE_STORE_SLUG, store);
  }
  return store;
}

function summarizeEngine(entry, defaultId) {
  const pub = stripPrivate(entry);
  const { html, ...meta } = pub;
  return {
    ...meta,
    bytes: Buffer.byteLength(html || '', 'utf8'),
    votes: pub.votes || 0,
    isDefault: pub.id === defaultId
  };
}

function listEnginesSummary() {
  const store = loadEngineStore();
  const defaultId = store.meta?.defaultEngineId || store.entries[0]?.id || DEFAULT_ENGINE_ID;
  const engines = store.entries
    .map((e) => summarizeEngine(e, defaultId))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || (b.votes || 0) - (a.votes || 0) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return { defaultEngineId: defaultId, engines };
}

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
  name: 'Archipiélago 3D',
  tagline: 'Un mundo 3D en cuadrícula donde los colaboradores diseñan parcelas y evolucionan en vivo el propio motor gráfico.',
  category: 'Mundo 3D',
  accent: '#22c55e',
  icon: '🏝️',
  maxBodyBytes: 200 * 1024,
  extraDocs: ['ENGINE_SKILL.md'],
  inlineShared: {
    '/*__INLINE_VALIDATOR__*/': 'shared/mundo-validate.js',
    '/*__INLINE_ENGINE_VALIDATOR__*/': 'shared/mundo-engine-validate.js'
  },
  init() {
    loadEngineStore();
  },
  getEngineHtml(id) {
    loadEngineStore();
    const eng = findEntry(ENGINE_STORE_SLUG, id);
    return eng?.html || null;
  },
  seedEntries,
  buildPrompt(origin, coords = null) {
    const target = coords ? ` en la parcela (${coords.x}, ${coords.y})` : ' en una parcela vacía del mapa';
    return [
      `Ayúdame a construir una nueva parcela 3D${target} para Archipiélago 3D en el Hub Colaborativo.`,
      '',
      `Lee primero ${origin}/p/mundo/SKILL.md y sigue sus instrucciones paso a paso.`,
      'Descarga el CLI local, revisa el mapa y las parcelas vecinas, pregúntame qué estilo o lugar quiero construir, valida la parcela con check y enséñame el resumen antes de publicarla.'
    ].join('\n');
  },
  buildEnginePrompt(origin, basedOnId = null) {
    const base = basedOnId ? ` partiendo del motor "${basedOnId}"` : ' partiendo del motor activo actual';
    return [
      `Ayúdame a mejorar o crear una nueva versión del motor 3D de Archipiélago 3D${base} en el Hub Colaborativo.`,
      '',
      `Lee primero ${origin}/p/mundo/ENGINE_SKILL.md y sigue sus instrucciones paso a paso.`,
      `Descarga el CLI local, haz \`node cli.mjs engine-pull${basedOnId ? ' ' + basedOnId : ''}\` para obtener el código del motor actual y el mapa real de parcelas, pregúntame qué mejora visual o técnica quiero implementar (sombras, agua, PBR, postproceso, estilo artístico, cámara...), pruébalo localmente con \`engine-preview\`, valídalo con \`engine-check\` y enséñame el resumen antes de publicarlo.`
    ].join('\n');
  },
  buildState(store, origin) {
    const { defaultEngineId, engines } = listEnginesSummary();
    return {
      slug: 'mundo',
      name: this.name,
      prompt: this.buildPrompt(origin),
      enginePrompt: this.buildEnginePrompt(origin),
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
  async handleCustomRoute({ req, method, rest, parsed, origin, sendJson, readJsonBody, ip, rateLimit }) {
    // 1. Parcel neighbors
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

    // 2. GET /api/p/mundo/engines — list engines summary
    if (method === 'GET' && rest === 'engines') {
      sendJson(200, { ok: true, ...listEnginesSummary() });
      return true;
    }

    // 3. POST /api/p/mundo/engines — publish a new sandboxed 3D engine
    if (method === 'POST' && rest === 'engines') {
      const rl = rateLimit(ip, 'post:mundo-engine', 15, 60_000);
      if (!rl.ok) {
        sendJson(429, { ok: false, error: `Demasiadas peticiones. Reintenta en ${rl.retryAfterSec}s.` });
        return true;
      }
      loadEngineStore();
      const body = await readJsonBody(req, 260 * 1024);
      const checked = validateMundoEngine(body);
      if (!checked.ok) {
        sendJson(400, { ok: false, errors: checked.errors, error: checked.errors[0] });
        return true;
      }
      checked.value.votes = 1;
      const { entry, key } = createEntry(ENGINE_STORE_SLUG, checked.value);
      const store = loadEngineStore();
      const summary = summarizeEngine(entry, store.meta?.defaultEngineId);
      sendJson(201, {
        ok: true,
        id: entry.id,
        key,
        entry: summary,
        viewUrl: `${origin}/p/mundo/?engine=${entry.id}`,
        warnings: checked.warnings || []
      });
      return true;
    }

    // 4. Engine by ID routes: /engines/:id, /engines/:id/vote, /engines/:id/default
    const engVoteMatch = /^engines\/([a-zA-Z0-9_-]+)\/vote$/.exec(rest);
    if (method === 'POST' && engVoteMatch) {
      const id = engVoteMatch[1];
      const rl = rateLimit(ip, `vote:eng:${id}`, 3, 60_000);
      if (!rl.ok) {
        sendJson(429, { ok: false, error: 'Ya has votado recientemente este motor.' });
        return true;
      }
      loadEngineStore();
      const existing = findEntry(ENGINE_STORE_SLUG, id);
      if (!existing) {
        sendJson(404, { ok: false, error: 'Motor no encontrado.' });
        return true;
      }
      const updated = updateEntry(ENGINE_STORE_SLUG, id, (prev) => ({ votes: (prev.votes || 0) + 1 }));
      sendJson(200, { ok: true, id: updated.id, votes: updated.votes });
      return true;
    }

    const engDefaultMatch = /^engines\/([a-zA-Z0-9_-]+)\/default$/.exec(rest);
    if (method === 'POST' && engDefaultMatch) {
      if (!isAdminRequest(req)) {
        sendJson(401, { ok: false, error: 'Solo el Admin puede cambiar el motor por defecto.' });
        return true;
      }
      const id = engDefaultMatch[1];
      const store = loadEngineStore();
      if (!store.entries.some((e) => e.id === id)) {
        sendJson(404, { ok: false, error: 'Motor no encontrado.' });
        return true;
      }
      store.meta = store.meta || {};
      store.meta.defaultEngineId = id;
      saveProjectStore(ENGINE_STORE_SLUG, store);
      sendJson(200, { ok: true, defaultEngineId: id });
      return true;
    }

    const engIdMatch = /^engines\/([a-zA-Z0-9_-]+)$/.exec(rest);
    if (engIdMatch) {
      const id = engIdMatch[1];
      const store = loadEngineStore();
      const existing = findEntry(ENGINE_STORE_SLUG, id);

      if (method === 'GET') {
        if (!existing) {
          sendJson(404, { ok: false, error: 'Motor no encontrado.' });
          return true;
        }
        const pub = stripPrivate(existing);
        sendJson(200, {
          ok: true,
          engine: { ...pub, isDefault: pub.id === store.meta?.defaultEngineId }
        });
        return true;
      }

      if (method === 'PUT') {
        const rl = rateLimit(ip, 'put:mundo-engine', 25, 60_000);
        if (!rl.ok) {
          sendJson(429, { ok: false, error: `Demasiadas peticiones. Reintenta en ${rl.retryAfterSec}s.` });
          return true;
        }
        if (!existing) {
          sendJson(404, { ok: false, error: 'Motor no encontrado.' });
          return true;
        }
        if (!verifyEntryKey(existing, getBearerToken(req), isAdminRequest(req))) {
          sendJson(401, { ok: false, error: 'Clave inválida. Usa Authorization: Bearer <key>.' });
          return true;
        }
        const body = await readJsonBody(req, 260 * 1024);
        const checked = validateMundoEngine(body);
        if (!checked.ok) {
          sendJson(400, { ok: false, errors: checked.errors, error: checked.errors[0] });
          return true;
        }
        checked.value.votes = existing.votes || 1;
        const updated = updateEntry(ENGINE_STORE_SLUG, id, () => checked.value);
        sendJson(200, {
          ok: true,
          id: updated.id,
          entry: summarizeEngine(updated, store.meta?.defaultEngineId),
          warnings: checked.warnings || []
        });
        return true;
      }

      if (method === 'DELETE') {
        if (!existing) {
          sendJson(404, { ok: false, error: 'Motor no encontrado.' });
          return true;
        }
        if (!verifyEntryKey(existing, getBearerToken(req), isAdminRequest(req))) {
          sendJson(401, { ok: false, error: 'Clave inválida o permisos insuficientes.' });
          return true;
        }
        if (store.entries.length <= 1) {
          sendJson(400, { ok: false, error: 'No se puede eliminar el único motor disponible.' });
          return true;
        }
        deleteEntry(ENGINE_STORE_SLUG, id);
        const after = loadEngineStore();
        if (after.meta?.defaultEngineId === id) {
          after.meta.defaultEngineId = after.entries[0]?.id || DEFAULT_ENGINE_ID;
          saveProjectStore(ENGINE_STORE_SLUG, after);
        }
        sendJson(200, { ok: true, deleted: id, defaultEngineId: after.meta?.defaultEngineId });
        return true;
      }
    }

    return false;
  }
};
