#!/usr/bin/env node
/**
 * Publishes the newest built .vsix to Open VSX.
 *
 * Replaces an npm script that embedded PowerShell (`Get-ChildItem`,
 * `$env:OVSX_PAT`). npm runs scripts through cmd.exe on Windows and sh
 * elsewhere, so that line could not work in either — it would have failed at
 * the moment of publishing.
 *
 * The token is read from the environment and passed straight to ovsx. It is
 * never logged, and never written to disk.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const pat = process.env.OVSX_PAT;
if (!pat) {
  console.error('OVSX_PAT is not set. Export your Open VSX access token and re-run.');
  process.exit(1);
}

const vsix = fs.readdirSync(root)
  .filter(f => f.endsWith('.vsix'))
  .map(f => ({ f, t: fs.statSync(path.join(root, f)).mtimeMs }))
  .sort((a, b) => b.t - a.t)[0];

if (!vsix) {
  console.error('No .vsix found. Run `npm run vsix` first.');
  process.exit(1);
}

const expected = 'r1-hardware-engine-' + JSON.parse(
  fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version + '.vsix';

if (vsix.f !== expected) {
  console.error('Newest .vsix is ' + vsix.f + ' but package.json says ' + expected + '.');
  console.error('Refusing to publish a stale package — run `npm run vsix` first.');
  process.exit(1);
}

console.log('Publishing ' + vsix.f + ' to Open VSX...');
const r = spawnSync('npx', ['ovsx', 'publish', path.join(root, vsix.f), '--pat', pat], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
process.exit(r.status ?? 1);
