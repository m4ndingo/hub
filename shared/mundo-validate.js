export const MUNDO_LIMITS = {
  minCoord: -10,
  maxCoord: 10,
  parcelSize: 20,
  maxObjects: 300,
  maxHeight: 40,
  maxBytes: 160 * 1024,
  maxLights: 8,
  maxTerrainGrid: 17,
  maxExtraBytes: 8 * 1024
};

export const MUNDO_BIOMES = ['plaza', 'grass', 'sand', 'stone', 'snow', 'water', 'volcanic', 'forest', 'neon'];
export const MUNDO_KINDS = [
  'box', 'cylinder', 'cone', 'sphere', 'pyramid',
  'torus', 'capsule', 'prism', 'ramp', 'arch', 'icosahedron', 'plane'
];
export const MUNDO_EDGES = ['open', 'road', 'river', 'bridge', 'coast', 'wall', 'garden'];
export const MUNDO_ANIMS = ['spin', 'bob', 'pulse', 'sway', 'orbit'];
export const MUNDO_MATERIALS = ['matte', 'stone', 'wood', 'metal', 'glass', 'water', 'foliage', 'neon'];

const HEX_RE = /^#[0-9a-f]{6}$/i;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function cleanStr(v, max, fallback = '') {
  if (typeof v !== 'string') return fallback;
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || fallback;
}

function sanitizeJson(val, depth = 0) {
  if (depth > 5) return null;
  if (val === null || typeof val === 'boolean') return val;
  if (typeof val === 'number') return Number.isFinite(val) ? Number(val.toFixed(4)) : 0;
  if (typeof val === 'string') return val.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, 512);
  if (Array.isArray(val)) return val.slice(0, 128).map((item) => sanitizeJson(item, depth + 1));
  if (typeof val === 'object') {
    const out = {};
    let count = 0;
    for (const [k, v] of Object.entries(val)) {
      if (FORBIDDEN_KEYS.has(k) || count >= 48) continue;
      const ck = cleanStr(k, 40);
      if (!ck) continue;
      out[ck] = sanitizeJson(v, depth + 1);
      count++;
    }
    return out;
  }
  return null;
}

function byteLengthOf(str) {
  return typeof Buffer !== 'undefined' && Buffer.byteLength ? Buffer.byteLength(str, 'utf8') : str.length;
}

export function validateParcel(input) {
  const errors = [];
  const warnings = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['El archivo debe ser un objeto JSON de parcela.'] };
  }

  const x = Number(input.x);
  const y = Number(input.y);
  if (!Number.isInteger(x) || x < MUNDO_LIMITS.minCoord || x > MUNDO_LIMITS.maxCoord) {
    errors.push(`"x" debe ser un entero entre ${MUNDO_LIMITS.minCoord} y ${MUNDO_LIMITS.maxCoord}.`);
  }
  if (!Number.isInteger(y) || y < MUNDO_LIMITS.minCoord || y > MUNDO_LIMITS.maxCoord) {
    errors.push(`"y" debe ser un entero entre ${MUNDO_LIMITS.minCoord} y ${MUNDO_LIMITS.maxCoord}.`);
  }

  const title = cleanStr(input.title, 48);
  if (title.length < 2) errors.push('"title" debe tener entre 2 y 48 caracteres.');
  const author = cleanStr(input.author, 36, 'Anónimo');
  const agent = cleanStr(input.agent, 48, 'Sin especificar');
  const idea = cleanStr(input.idea, 240, '');

  const biome = MUNDO_BIOMES.includes(input.biome) ? input.biome : 'grass';
  if (input.biome && !MUNDO_BIOMES.includes(input.biome)) {
    warnings.push(`Bioma "${input.biome}" no reconocido; usando "grass".`);
  }

  const groundColor = HEX_RE.test(input.groundColor || '') ? input.groundColor.toLowerCase() : '#3b6e4c';
  const baseHeight = isNum(input.baseHeight) ? clamp(input.baseHeight, 0.2, 4) : 0.8;

  const edges = { n: 'open', s: 'open', e: 'open', w: 'open' };
  if (input.edges && typeof input.edges === 'object') {
    for (const dir of ['n', 's', 'e', 'w']) {
      if (MUNDO_EDGES.includes(input.edges[dir])) edges[dir] = input.edges[dir];
    }
  }

  if (!Array.isArray(input.objects) || input.objects.length === 0) {
    errors.push('"objects" debe ser un array con al menos 1 objeto 3D.');
  } else if (input.objects.length > MUNDO_LIMITS.maxObjects) {
    errors.push(`Demasiados objetos (${input.objects.length}); el máximo es ${MUNDO_LIMITS.maxObjects}.`);
  }

  const cleanObjects = [];
  if (Array.isArray(input.objects)) {
    const half = MUNDO_LIMITS.parcelSize / 2;
    input.objects.slice(0, MUNDO_LIMITS.maxObjects).forEach((o, idx) => {
      if (!o || typeof o !== 'object') {
        errors.push(`Objeto #${idx + 1} inválido.`);
        return;
      }
      const kind = MUNDO_KINDS.includes(o.kind) ? o.kind : null;
      if (!kind) {
        errors.push(`Objeto #${idx + 1}: "kind" debe ser uno de ${MUNDO_KINDS.join(', ')}.`);
        return;
      }
      if (!Array.isArray(o.pos) || o.pos.length !== 3 || !o.pos.every(isNum)) {
        errors.push(`Objeto #${idx + 1}: "pos" debe ser [x, y, z].`);
        return;
      }
      if (!Array.isArray(o.size) || o.size.length !== 3 || !o.size.every(isNum)) {
        errors.push(`Objeto #${idx + 1}: "size" debe ser [sx, sy, sz].`);
        return;
      }
      const [px, py, pz] = o.pos;
      const [sx, sy, sz] = o.size;
      if (Math.abs(px) > half + 0.5 || Math.abs(pz) > half + 0.5) {
        errors.push(`Objeto #${idx + 1}: pos X/Z (${px}, ${pz}) fuera de la parcela [-${half}, ${half}].`);
        return;
      }
      if (py < -2 || py > MUNDO_LIMITS.maxHeight) {
        errors.push(`Objeto #${idx + 1}: pos Y (${py}) fuera de [-2, ${MUNDO_LIMITS.maxHeight}].`);
        return;
      }
      if (sx <= 0.04 || sy <= 0.04 || sz <= 0.04 || sx > 22 || sy > 36 || sz > 22) {
        errors.push(`Objeto #${idx + 1}: "size" fuera de rango (0.04..22 en X/Z, 0.04..36 en Y).`);
        return;
      }
      const rot = Array.isArray(o.rot) && o.rot.length === 3 && o.rot.every(isNum)
        ? o.rot.map((r) => Number(r.toFixed(3)))
        : [0, 0, 0];
      const color = HEX_RE.test(o.color || '') ? o.color.toLowerCase() : '#cbd5e1';
      const emissive = isNum(o.emissive) ? clamp(Number(o.emissive), 0, 1) : 0;

      let material = null;
      if (o.material && typeof o.material === 'object' && !Array.isArray(o.material)) {
        const type = MUNDO_MATERIALS.includes(o.material.type) ? o.material.type : 'matte';
        const roughness = isNum(o.material.roughness) ? Number(clamp(o.material.roughness, 0.04, 1).toFixed(3)) : (type === 'metal' ? 0.25 : type === 'glass' || type === 'water' ? 0.12 : 0.72);
        const metalness = isNum(o.material.metalness) ? Number(clamp(o.material.metalness, 0, 1).toFixed(3)) : (type === 'metal' ? 0.85 : 0);
        const opacity = isNum(o.material.opacity) ? Number(clamp(o.material.opacity, 0.08, 1).toFixed(3)) : (type === 'glass' ? 0.45 : type === 'water' ? 0.72 : 1);
        material = { type, roughness, metalness, opacity };
      } else if (typeof o.material === 'string' && MUNDO_MATERIALS.includes(o.material)) {
        const type = o.material;
        material = {
          type,
          roughness: type === 'metal' ? 0.25 : type === 'glass' || type === 'water' ? 0.12 : 0.72,
          metalness: type === 'metal' ? 0.85 : 0,
          opacity: type === 'glass' ? 0.45 : type === 'water' ? 0.72 : 1
        };
      }

      let anim = null;
      if (o.anim && typeof o.anim === 'object' && MUNDO_ANIMS.includes(o.anim.type)) {
        anim = {
          type: o.anim.type,
          speed: isNum(o.anim.speed) ? clamp(o.anim.speed, -8, 8) : 1,
          amp: isNum(o.anim.amp) ? clamp(o.anim.amp, 0.02, 4) : 0.25
        };
      }

      cleanObjects.push({
        kind,
        pos: [Number(px.toFixed(3)), Number(py.toFixed(3)), Number(pz.toFixed(3))],
        size: [Number(sx.toFixed(3)), Number(sy.toFixed(3)), Number(sz.toFixed(3))],
        rot,
        color,
        emissive,
        ...(material ? { material } : {}),
        ...(anim ? { anim } : {})
      });
    });
  }

  // Optional terrain heightmap: { grid: N (2..17), heights: N*N numbers in [-3, 12] }
  let terrain = null;
  if (input.terrain !== undefined && input.terrain !== null) {
    if (typeof input.terrain !== 'object' || Array.isArray(input.terrain)) {
      errors.push('"terrain" debe ser un objeto { grid, heights }.');
    } else {
      const grid = Number(input.terrain.grid);
      const heights = input.terrain.heights;
      if (!Number.isInteger(grid) || grid < 2 || grid > MUNDO_LIMITS.maxTerrainGrid) {
        errors.push(`"terrain.grid" debe ser un entero entre 2 y ${MUNDO_LIMITS.maxTerrainGrid}.`);
      } else if (!Array.isArray(heights) || heights.length !== grid * grid || !heights.every(isNum)) {
        errors.push(`"terrain.heights" debe tener exactamente ${grid * grid} números.`);
      } else {
        terrain = {
          grid,
          heights: heights.map((h) => Number(clamp(h, -3, 12).toFixed(3)))
        };
      }
    }
  }

  // Optional point lights: up to 8 lights { pos: [x,y,z], color, intensity, radius }
  let lights = null;
  if (input.lights !== undefined && input.lights !== null) {
    if (!Array.isArray(input.lights)) {
      errors.push('"lights" debe ser un array de luces puntuales.');
    } else if (input.lights.length > MUNDO_LIMITS.maxLights) {
      errors.push(`Demasiadas luces (${input.lights.length}); el máximo es ${MUNDO_LIMITS.maxLights}.`);
    } else if (input.lights.length > 0) {
      const half = MUNDO_LIMITS.parcelSize / 2;
      lights = [];
      input.lights.forEach((l, i) => {
        if (!l || typeof l !== 'object' || !Array.isArray(l.pos) || l.pos.length !== 3 || !l.pos.every(isNum)) {
          errors.push(`Luz #${i + 1}: "pos" debe ser [x, y, z].`);
          return;
        }
        const [lx, ly, lz] = l.pos;
        if (Math.abs(lx) > half + 0.5 || Math.abs(lz) > half + 0.5 || ly < -1 || ly > MUNDO_LIMITS.maxHeight) {
          errors.push(`Luz #${i + 1}: posición fuera de la parcela.`);
          return;
        }
        lights.push({
          pos: [Number(lx.toFixed(3)), Number(ly.toFixed(3)), Number(lz.toFixed(3))],
          color: HEX_RE.test(l.color || '') ? l.color.toLowerCase() : '#fde68a',
          intensity: isNum(l.intensity) ? Number(clamp(l.intensity, 0.1, 5).toFixed(2)) : 1.2,
          radius: isNum(l.radius) ? Number(clamp(l.radius, 1, 25).toFixed(2)) : 10
        });
      });
    }
  }

  // Optional forward-compatible extra metadata for community engines
  let extra = null;
  if (input.extra !== undefined && input.extra !== null) {
    if (typeof input.extra !== 'object' || Array.isArray(input.extra)) {
      errors.push('"extra" debe ser un objeto JSON plano.');
    } else {
      const cleanExtra = sanitizeJson(input.extra);
      const extraBytes = byteLengthOf(JSON.stringify(cleanExtra));
      if (extraBytes > MUNDO_LIMITS.maxExtraBytes) {
        errors.push(`"extra" supera el límite de ${Math.round(MUNDO_LIMITS.maxExtraBytes / 1024)} KB.`);
      } else if (Object.keys(cleanExtra).length > 0) {
        extra = cleanExtra;
      }
    }
  }

  const usesV2 = Boolean(
    terrain ||
    (lights && lights.length) ||
    extra ||
    cleanObjects.some((o) => o.material || !['box', 'cylinder', 'cone', 'sphere', 'pyramid'].includes(o.kind) || o.anim?.type === 'orbit')
  );

  const normalized = {
    spec: usesV2 ? 'hub-mundo/2' : 'hub-mundo/1',
    x,
    y,
    title,
    author,
    agent,
    idea,
    biome,
    groundColor,
    baseHeight,
    edges,
    objects: cleanObjects,
    ...(terrain ? { terrain } : {}),
    ...(lights && lights.length ? { lights } : {}),
    ...(extra ? { extra } : {})
  };

  const byteLen = byteLengthOf(JSON.stringify(normalized));
  if (byteLen > MUNDO_LIMITS.maxBytes) {
    errors.push(`Parcela demasiado pesada (${Math.round(byteLen / 1024)} KB > ${Math.round(MUNDO_LIMITS.maxBytes / 1024)} KB).`);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      objects: cleanObjects.length,
      lights: lights ? lights.length : 0,
      hasTerrain: Boolean(terrain),
      bytes: byteLen
    },
    value: normalized
  };
}
