// Brings the next patch accepted at /patches/ into this clone. Uses the CLI of this repository, not a download.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readPatchCli } from '../lib/patches.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-patch-'));
try {
  const cli = path.join(dir, 'hub-patch.mjs');
  fs.writeFileSync(cli, readPatchCli('https://hub.yoire.com'));
  process.exitCode = spawnSync(process.execPath, [cli, 'apply', ...process.argv.slice(2)], { stdio: 'inherit' }).status ?? 1;
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
