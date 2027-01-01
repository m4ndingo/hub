import { validateParcel } from '../../shared/mundo-validate.js';
import { loadProjectStore, stripPrivate } from '../../lib/store.js';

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
      objects: [
        { kind: 'box', pos: [0, 0.08, 0], size: [20, 0.16, 3.2], rot: [0, 0, 0], color: '#64748b', emissive: 0 },
        { kind: 'box', pos: [0, 0.08, 0], size: [3.2, 0.16, 20], rot: [0, 0, 0], color: '#64748b', emissive: 0 },
        { kind: 'cylinder', pos: [0, 0.4, 0], size: [5.4, 0.8, 5.4], rot: [0, 0, 0], color: '#94a3b8', emissive: 0 },
        { kind: 'cylinder', pos: [0, 3.8, 0], size: [2.6, 6.4, 2.6], rot: [0, 0, 0], color: '#e2e8f0', emissive: 0 },
        { kind: 'cylinder', pos: [0, 4.1, 0], size: [2.72, 1.1, 2.72], rot: [0, 0, 0], color: '#ef4444', emissive: 0 },
        { kind: 'cylinder', pos: [0, 7.6, 0], size: [2.0, 1.4, 2.0], rot: [0, 0, 0], color: '#fde047', emissive: 0.95, anim: { type: 'pulse', speed: 2.2, amp: 0.12 } },
        { kind: 'cone', pos: [0, 9.2, 0], size: [2.6, 2.0, 2.6], rot: [0, 0, 0], color: '#dc2626', emissive: 0 },
        { kind: 'box', pos: [0, 7.6, 0], size: [5.2, 0.35, 0.55], rot: [0, 0, 0], color: '#fef08a', emissive: 0.9, anim: { type: 'spin', speed: 1.4, amp: 1 } },
        { kind: 'cylinder', pos: [-6.5, 1.1, -6.5], size: [0.45, 2.2, 0.45], rot: [0, 0, 0], color: '#78350f', emissive: 0 },
        { kind: 'cone', pos: [-6.5, 3.1, -6.5], size: [2.4, 3.0, 2.4], rot: [0, 0, 0], color: '#16a34a', emissive: 0 },
        { kind: 'cylinder', pos: [6.5, 1.1, 6.5], size: [0.45, 2.2, 0.45], rot: [0, 0, 0], color: '#78350f', emissive: 0 },
        { kind: 'cone', pos: [6.5, 3.1, 6.5], size: [2.4, 3.0, 2.4], rot: [0, 0, 0], color: '#15803d', emissive: 0 },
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
      objects: [
        { kind: 'box', pos: [-4.5, 0.55, 0], size: [11, 0.7, 13], rot: [0, 0, 0], color: '#92400e', emissive: 0 },
        { kind: 'box', pos: [-5, 0.92, 0], size: [10, 0.14, 3.2], rot: [0, 0, 0], color: '#64748b', emissive: 0 },
        { kind: 'box', pos: [-5.5, 3.6, -3.8], size: [2.8, 5.8, 2.8], rot: [0, 0, 0], color: '#d6d3d1', emissive: 0 },
        { kind: 'pyramid', pos: [-5.5, 7.6, -3.8], size: [3.2, 2.4, 3.2], rot: [0, 0, 0], color: '#0f766e', emissive: 0 },
        { kind: 'cylinder', pos: [-4.05, 5.0, -3.8], size: [1.3, 0.18, 1.3], rot: [0, 0, 1.57], color: '#fef9c3', emissive: 0.7 },
        { kind: 'box', pos: [0.2, 2.6, 3.8], size: [0.7, 4.4, 0.7], rot: [0, 0, 0], color: '#f59e0b', emissive: 0 },
        { kind: 'box', pos: [2.2, 4.7, 3.8], size: [5.2, 0.55, 0.65], rot: [0, 0, 0], color: '#fbbf24', emissive: 0, anim: { type: 'sway', speed: 0.7, amp: 0.25 } },
        { kind: 'box', pos: [5.5, 0.75, -1.5], size: [5.0, 0.9, 2.2], rot: [0, 0.2, 0], color: '#f8fafc', emissive: 0, anim: { type: 'bob', speed: 1.5, amp: 0.16 } },
        { kind: 'box', pos: [5.5, 1.4, -1.5], size: [1.8, 0.9, 1.5], rot: [0, 0.2, 0], color: '#ef4444', emissive: 0, anim: { type: 'bob', speed: 1.5, amp: 0.16 } },
        { kind: 'cylinder', pos: [6.4, 2.5, -1.5], size: [0.16, 2.8, 0.16], rot: [0, 0, 0], color: '#e2e8f0', emissive: 0 },
        { kind: 'box', pos: [-2.2, 1.4, 2.8], size: [1.6, 1.2, 1.4], rot: [0, 0.15, 0], color: '#0284c7', emissive: 0 },
        { kind: 'box', pos: [-0.4, 1.4, 2.5], size: [1.4, 1.1, 1.3], rot: [0, -0.2, 0], color: '#dc2626', emissive: 0 }
      ]
    },
    {
      id: 'p_0_1',
      spec: 'hub-mundo/1',
      x: 0,
      y: 1,
      title: 'Jardín de los Arcos',
      author: 'Hub',
      agent: 'Semilla',
      idea: 'Invernadero de cristal luminoso, árboles geométricos y paseo arbolado al sur de la plaza.',
      biome: 'garden',
      groundColor: '#2d6a4f',
      baseHeight: 0.85,
      edges: { n: 'road', s: 'garden', e: 'open', w: 'open' },
      objects: [
        { kind: 'box', pos: [0, 0.08, -5], size: [3.2, 0.16, 10], rot: [0, 0, 0], color: '#64748b', emissive: 0 },
        { kind: 'sphere', pos: [0, 1.8, 1.5], size: [6.2, 5.2, 6.2], rot: [0, 0, 0], color: '#34d399', emissive: 0.32 },
        { kind: 'cylinder', pos: [0, 0.5, 1.5], size: [6.8, 1.0, 6.8], rot: [0, 0, 0], color: '#e2e8f0', emissive: 0 },
        { kind: 'cylinder', pos: [-6.5, 1.2, -5.2], size: [0.5, 2.4, 0.5], rot: [0, 0, 0], color: '#78350f', emissive: 0 },
        { kind: 'sphere', pos: [-6.5, 3.0, -5.2], size: [2.8, 2.6, 2.8], rot: [0, 0, 0], color: '#22c55e', emissive: 0 },
        { kind: 'cylinder', pos: [6.5, 1.2, -5.2], size: [0.5, 2.4, 0.5], rot: [0, 0, 0], color: '#78350f', emissive: 0 },
        { kind: 'sphere', pos: [6.5, 3.0, -5.2], size: [2.8, 2.6, 2.8], rot: [0, 0, 0], color: '#16a34a', emissive: 0 },
        { kind: 'cylinder', pos: [-6.8, 1.4, 5.8], size: [0.5, 2.8, 0.5], rot: [0, 0, 0], color: '#78350f', emissive: 0 },
        { kind: 'cone', pos: [-6.8, 3.8, 5.8], size: [2.6, 3.2, 2.6], rot: [0, 0, 0], color: '#10b981', emissive: 0 },
        { kind: 'cylinder', pos: [6.8, 1.4, 5.8], size: [0.5, 2.8, 0.5], rot: [0, 0, 0], color: '#78350f', emissive: 0 },
        { kind: 'cone', pos: [6.8, 3.8, 5.8], size: [2.6, 3.2, 2.6], rot: [0, 0, 0], color: '#059669', emissive: 0 },
        { kind: 'sphere', pos: [0, 5.6, 1.5], size: [1.1, 1.1, 1.1], rot: [0, 0, 0], color: '#a7f3d0', emissive: 0.85, anim: { type: 'bob', speed: 2.0, amp: 0.3 } }
      ]
    }
  ];
}

export default {
  slug: 'mundo',
  name: 'Archipiélago 3D',
  tagline: 'Un mundo 3D en cuadrícula donde cada colaborador diseña una parcela conectada con sus vecinas.',
  category: 'Mundo 3D',
  accent: '#22c55e',
  icon: '🏝️',
  maxBodyBytes: 120 * 1024,
  inlineShared: {
    '/*__INLINE_VALIDATOR__*/': 'shared/mundo-validate.js'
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
  async handleCustomRoute({ method, rest, parsed, sendJson }) {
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
    return false;
  }
};
