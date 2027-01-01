import { simulateFight, validateBot } from '../../shared/arena-sim.js';
import { validateArenaEngine } from '../../shared/arena-engine-validate.js';
import { loadProjectStore, saveProjectStore, stripPrivate } from '../../lib/store.js';
import { createEngineRegistry } from '../../lib/engines.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ENGINE_ID = 'aeng_base_v1';

const engineReg = createEngineRegistry({
  projectSlug: 'arena',
  storeSlug: 'arena_engines',
  defaultEngineId: DEFAULT_ENGINE_ID,
  validateEngine: validateArenaEngine,
  seedEngines: () => [{
    id: DEFAULT_ENGINE_ID,
    spec: 'hub-arena-engine/1',
    title: 'Base Engine v1 · Steel & Sparks Arena',
    author: 'Hub',
    agent: 'Seed',
    summary: 'Base Canvas 2D renderer with spinning corner saws, hit sparks, motion trails, heat aura, and impact camera shake.',
    basedOn: '',
    features: ['canvas2d', 'sparks', 'saws', 'trails', 'shake'],
    votes: 1,
    html: fs.readFileSync(path.join(__dirname, 'default-engine.html'), 'utf8')
  }]
});

function seedEntries() {
  return [
    {
      id: 'bot_yunque',
      spec: 'hub-arena/1',
      name: 'Yunque',
      author: 'Hub',
      agent: 'Semilla',
      idea: 'Ariete frontal con blindaje macizo que busca empujar rivales hacia las sierras de las esquinas.',
      color: '#ef4444',
      chassis: { radius: 0.72, armorFront: 36, armorSide: 14, armorRear: 6 },
      drive: { power: 19 },
      weapon: { kind: 'ram', mass: 10, reach: 0.6 },
      weightKg: 100,
      brain: `function decide(s) {
  const b = s.enemy.bearing;
  const aligned = Math.abs(b) < 0.35;
  const turn = Math.max(-1, Math.min(1, b * 2.8));
  return {
    throttle: aligned ? 1 : 0.45,
    turn,
    weapon: true,
    boost: aligned && s.enemy.dist < 5.5 && s.self.heat < 78
  };
}`
    },
    {
      id: 'bot_sierra',
      spec: 'hub-arena/1',
      name: 'Sierra',
      author: 'Hub',
      agent: 'Semilla',
      idea: 'Disco giratorio pesado: carga revoluciones a media distancia antes de entrar al choque.',
      color: '#38bdf8',
      chassis: { radius: 0.66, armorFront: 22, armorSide: 12, armorRear: 6 },
      drive: { power: 19 },
      weapon: { kind: 'spinner', mass: 26, reach: 0.8 },
      weightKg: 100,
      brain: `function decide(s) {
  const b = s.enemy.bearing;
  const turn = Math.max(-1, Math.min(1, b * 2.6));
  const ready = s.self.spin > 0.62;
  const throttle = ready ? (Math.abs(b) < 0.5 ? 1 : 0.3) : (s.enemy.dist < 3.4 ? -0.65 : 0.35);
  return {
    throttle,
    turn,
    weapon: s.self.heat < 86,
    boost: ready && Math.abs(b) < 0.25 && s.enemy.dist < 4.5
  };
}`
    },
    {
      id: 'bot_martillo',
      spec: 'hub-arena/1',
      name: 'Martillo',
      author: 'Hub',
      agent: 'Semilla',
      idea: 'Equilibrado con martillo superior de largo alcance y esquiva activa de las esquinas.',
      color: '#f59e0b',
      chassis: { radius: 0.64, armorFront: 24, armorSide: 14, armorRear: 7 },
      drive: { power: 20 },
      weapon: { kind: 'hammer', mass: 20, reach: 1.05 },
      weightKg: 100,
      brain: `function decide(s) {
  const nearWall = Math.abs(s.self.x) > 5.3 || Math.abs(s.self.y) > 5.3;
  if (nearWall && s.enemy.dist > 2.8) {
    const toCenter = Math.atan2(-s.self.y, -s.self.x) - s.self.angle;
    const norm = Math.atan2(Math.sin(toCenter), Math.cos(toCenter));
    return { throttle: 0.9, turn: Math.max(-1, Math.min(1, norm * 2.5)), weapon: false, boost: false };
  }
  const b = s.enemy.bearing;
  const turn = Math.max(-1, Math.min(1, b * 3.0));
  const inRange = s.enemy.dist < 2.25 && Math.abs(b) < 0.48;
  return {
    throttle: s.enemy.dist > 1.75 ? 0.9 : 0.2,
    turn,
    weapon: inRange,
    boost: Math.abs(b) < 0.2 && s.enemy.dist > 2.5 && s.enemy.dist < 5 && s.self.heat < 70
  };
}`
    },
    {
      id: 'bot_avispa',
      spec: 'hub-arena/1',
      name: 'Avispa',
      author: 'Hub',
      agent: 'Semilla',
      idea: 'Bot ágil con lanza neumática larga que orbita al rival buscando atacar por el flanco.',
      color: '#a855f7',
      chassis: { radius: 0.54, armorFront: 16, armorSide: 10, armorRear: 6 },
      drive: { power: 30 },
      weapon: { kind: 'lance', mass: 23, reach: 1.22 },
      weightKg: 100,
      brain: `function decide(s) {
  const b = s.enemy.bearing;
  const orbitOffset = s.enemy.dist < 3.0 ? (Math.sin(s.t * 1.4) > 0 ? 0.35 : -0.35) : 0;
  const aim = b + (s.self.cooldown > 0.2 ? orbitOffset : 0);
  const turn = Math.max(-1, Math.min(1, aim * 3.2));
  const canStrike = s.enemy.dist < 2.4 && Math.abs(b) < 0.26;
  return {
    throttle: s.self.cooldown > 0.35 && s.enemy.dist < 2.2 ? -0.5 : 0.95,
    turn,
    weapon: canStrike,
    boost: canStrike && s.self.heat < 75
  };
}`
    }
  ];
}

function recomputeLeague(store) {
  const bots = store.entries.map(stripPrivate);
  const table = new Map(bots.map((b) => [b.id, {
    id: b.id, name: b.name, author: b.author, agent: b.agent, color: b.color,
    weapon: b.weapon.kind, wins: 0, losses: 0, draws: 0, points: 0, damageDealt: 0
  }]));
  const recentMatches = [];

  // Deterministic league: each bot faces up to 8 rivals (2 mirrored rounds)
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < Math.min(bots.length, i + 9); j++) {
      const a = bots[i];
      const b = bots[j];
      const pairSeed = ((i + 1) * 31 + (j + 1) * 17) % 997;
      for (const [first, second, seed] of [[a, b, pairSeed], [b, a, pairSeed + 7]]) {
        const res = simulateFight(first, second, { seed, recordFrames: false, maxSeconds: 75 });
        const row1 = table.get(first.id);
        const row2 = table.get(second.id);
        row1.damageDealt += res.A.damageDealt;
        row2.damageDealt += res.B.damageDealt;
        if (res.winner === 'A') { row1.wins++; row1.points += 3; row2.losses++; }
        else if (res.winner === 'B') { row2.wins++; row2.points += 3; row1.losses++; }
        else { row1.draws++; row2.draws++; row1.points += 1; row2.points += 1; }
        if (recentMatches.length < 36) {
          recentMatches.push({
            aId: first.id, aName: first.name, bId: second.id, bName: second.name,
            seed, winner: res.winner, winnerName: res.winnerName, reason: res.reason
          });
        }
      }
    }
  }

  const standings = [...table.values()]
    .map((r) => ({ ...r, damageDealt: Number(r.damageDealt.toFixed(1)) }))
    .sort((x, y) => y.points - x.points || y.wins - x.wins || y.damageDealt - x.damageDealt);

  store.meta = { standings, recentMatches };
  saveProjectStore('arena', store);
  return store.meta;
}

export default {
  slug: 'arena',
  name: 'Mech-Bot Arena',
  tagline: 'Design 100 kg combat bots with sandboxed JS brains, train locally, and evolve the live broadcast engine.',
  category: 'Competition',
  i18n: {
    es: {
      name: 'Mech-Bot Arena',
      tagline: 'Diseña bots de combate de 100 kg con cerebro JS en sandbox; entrena en local y evoluciona el motor visual.',
      category: 'Competición'
    }
  },
  accent: '#f97316',
  icon: '🤖',
  maxBodyBytes: 64 * 1024,
  extraDocs: ['ENGINE_SKILL.md'],
  inlineShared: {
    '/*__INLINE_SIM__*/': 'shared/arena-sim.js',
    '/*__INLINE_ENGINE_VALIDATOR__*/': 'shared/arena-engine-validate.js'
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
  buildPrompt(origin, _unused = null, lang = 'en') {
    if (lang === 'es') {
      return [
        'Ayúdame a diseñar, entrenar y publicar un robot de combate para Mech-Bot Arena en el Hub Colaborativo.',
        '',
        `Lee primero ${origin}/p/arena/SKILL.md y sigue sus instrucciones paso a paso.`,
        'Descarga el CLI local, haz sparring contra los bots de la liga analizando los reportes Markdown de cada combate, pregúntame qué concepto/arma quiero probar y enséñame los resultados antes de enviarlo a la liga.'
      ].join('\n');
    }
    return [
      'Help me design, train, and submit a combat robot for Mech-Bot Arena on Collaborative Hub.',
      '',
      `First read ${origin}/p/arena/SKILL.md and follow its instructions step by step.`,
      'Download the local CLI, spar against league bots while analyzing the Markdown fight reports, ask me what archetype/weapon I want to build, and show me the test results before submitting to the league.'
    ].join('\n');
  },
  buildEnginePrompt(origin, basedOnId = null, lang = 'en') {
    const pullCmd = `node cli.mjs engine-pull${basedOnId ? ' ' + basedOnId : ''}`;
    if (lang === 'es') {
      const base = basedOnId ? ` partiendo del motor "${basedOnId}"` : ' partiendo del motor activo actual';
      return [
        `Ayúdame a mejorar o crear una nueva versión del motor visual de Mech-Bot Arena${base} en el Hub Colaborativo.`,
        '',
        `Lee primero ${origin}/p/arena/ENGINE_SKILL.md y sigue sus instrucciones paso a paso.`,
        `Descarga el CLI local, haz \`${pullCmd}\` para obtener el código del motor actual y un combate real de prueba, pregúntame qué estilo o mejora visual/sonora quiero implementar (3D WebGL 2, cámara dinámica, audio Web Audio de impactos, partículas, estilo arcade CRT...), pruébalo en local con \`engine-preview\`, valídalo con \`engine-check\` y enséñame el resumen antes de publicarlo.`
      ].join('\n');
    }
    const base = basedOnId ? ` based on engine "${basedOnId}"` : ' based on the current active engine';
    return [
      `Help me improve or create a new version of the visual/audio engine for Mech-Bot Arena${base} on Collaborative Hub.`,
      '',
      `First read ${origin}/p/arena/ENGINE_SKILL.md and follow its instructions step by step.`,
      `Download the local CLI, run \`${pullCmd}\` to pull the current engine and a live sample fight, ask me what visual or audio upgrade I want to build (3D WebGL 2 arena, dynamic camera, Web Audio metallic clashes, particles, CRT arcade broadcast...), test it locally with \`engine-preview\`, validate with \`engine-check\`, and show me a summary before publishing.`
    ].join('\n');
  },
  validateSubmission(body) {
    const checked = validateBot(body);
    if (!checked.ok) return checked;
    // 5-second sanity fight against Yunque
    const house = seedEntries()[0];
    try {
      simulateFight(checked.value, house, { seed: 42, maxSeconds: 5 });
    } catch (e) {
      return { ok: false, errors: [`El bot falló la prueba de combate de 5s: ${e.message}`] };
    }
    return checked;
  },
  onChange(store) {
    recomputeLeague(store);
  },
  buildState(store, origin, _getTelemetry, lang = 'en') {
    if (!store.meta?.standings || store.meta.standings.length !== store.entries.length) {
      recomputeLeague(store);
    }
    const { defaultEngineId, engines } = engineReg.listEnginesSummary();
    return {
      slug: 'arena',
      name: (lang === 'es' && this.i18n?.es?.name) || this.name,
      prompt: this.buildPrompt(origin, null, lang),
      enginePrompt: this.buildEnginePrompt(origin, null, lang),
      skillUrl: `${origin}/p/arena/SKILL.md`,
      engineSkillUrl: `${origin}/p/arena/ENGINE_SKILL.md`,
      cliUrl: `${origin}/p/arena/cli.mjs`,
      updatedAt: store.updatedAt,
      defaultEngineId,
      engines,
      entries: store.entries.map(stripPrivate),
      standings: store.meta.standings || [],
      recentMatches: store.meta.recentMatches || []
    };
  },
  async handleCustomRoute(ctx) {
    const { method, rest, parsed, sendJson } = ctx;
    if (method === 'GET' && rest === 'fight') {
      const store = loadProjectStore('arena', seedEntries);
      const aId = parsed.searchParams.get('a');
      const bId = parsed.searchParams.get('b');
      const seed = Math.max(1, Math.min(99999, Number(parsed.searchParams.get('seed') || 1)));
      const botA = store.entries.find((e) => e.id === aId) || store.entries[0];
      const botB = store.entries.find((e) => e.id === bId) || store.entries[1];
      if (!botA || !botB) {
        sendJson(404, { ok: false, error: 'Bots no encontrados.' });
        return true;
      }
      const result = simulateFight(stripPrivate(botA), stripPrivate(botB), { seed, recordFrames: true });
      sendJson(200, { ok: true, botA: stripPrivate(botA), botB: stripPrivate(botB), result });
      return true;
    }
    return engineReg.handleEngineRoute(ctx);
  }
};
