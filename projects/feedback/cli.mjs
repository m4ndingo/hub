#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ORIGIN = process.env.HUB_ORIGIN || '{{ORIGIN}}';

/*__INLINE_FEEDBACK_VALIDATOR__*/
/*__INLINE_FEEDBACK_CLI__*/

const args = process.argv.slice(2);
const subArgs = args[0] === 'feedback' ? args.slice(1) : args;

try {
  await runFeedbackCli(subArgs, { origin: ORIGIN, defaultProject: 'hub' });
} catch (err) {
  console.error('Error:', err.message);
  process.exit(1);
}
