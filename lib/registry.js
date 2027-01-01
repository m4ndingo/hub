import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mundo from '../projects/mundo/meta.js';
import arena from '../projects/arena/meta.js';
import galeria from '../projects/galeria/meta.js';
import metahub from '../projects/metahub/meta.js';
import { loadProjectStore } from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

export const PROJECTS = [mundo, arena, galeria, metahub];
export const PROJECT_MAP = new Map(PROJECTS.map((p) => [p.slug, p]));

export function initAllStores() {
  for (const p of PROJECTS) {
    loadProjectStore(p.slug, p.seedEntries);
    if (typeof p.init === 'function') p.init();
  }
}

export function readProjectDoc(slug, filename, origin) {
  const file = path.join(ROOT_DIR, 'projects', slug, filename);
  const raw = fs.readFileSync(file, 'utf8');
  return raw.replaceAll('{{ORIGIN}}', origin);
}

export function readProjectSkill(slug, origin) {
  return readProjectDoc(slug, 'SKILL.md', origin);
}

export function readProjectCli(slug, origin) {
  const p = PROJECT_MAP.get(slug);
  const file = path.join(ROOT_DIR, 'projects', slug, 'cli.mjs');
  let raw = fs.readFileSync(file, 'utf8');
  raw = raw.replaceAll('{{ORIGIN}}', origin);
  if (p?.inlineShared) {
    for (const [token, relPath] of Object.entries(p.inlineShared)) {
      const sharedCode = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8')
        .replace(/^export\s+/gm, '');
      raw = raw.replace(token, () => sharedCode);
    }
  }
  if (raw.includes('/*__INLINE_FEEDBACK_VALIDATOR__*/')) {
    const fbVal = fs.readFileSync(path.join(ROOT_DIR, 'shared', 'feedback-validate.js'), 'utf8').replace(/^export\s+/gm, '');
    raw = raw.replace('/*__INLINE_FEEDBACK_VALIDATOR__*/', () => fbVal);
  }
  if (raw.includes('/*__INLINE_FEEDBACK_CLI__*/')) {
    const fbCli = fs.readFileSync(path.join(ROOT_DIR, 'shared', 'feedback-cli-core.js'), 'utf8').replace(/^export\s+/gm, '');
    raw = raw.replace('/*__INLINE_FEEDBACK_CLI__*/', () => fbCli);
  }
  return raw;
}
