#!/usr/bin/env node
// Turns the drift report of tools/check-spec-drift.mjs into evidence somebody can read: for each domain
// it names, the diff between our vendored spec and the upstream file, in <out>/<domain>.diff.
//   DRIFT="<report>" node tools/spec-drift-evidence.mjs <api-specs checkout> <out dir>
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { DOMAINS } from './domains.config.mjs';

// "banking: effective file/path changed (dist/standards/…/x.yaml, <sha256>)"
export function driftedFiles(report) {
  return [
    ...report.matchAll(
      /^([\w-]+): effective file\/path changed \((dist\/standards\/[\w./-]+\.ya?ml), [0-9a-f]{64}\)$/gm,
    ),
  ]
    .map(([, id, file]) => ({ id, file, ours: DOMAINS.find((d) => d.id === id)?.specPath }))
    .filter((d) => d.ours && !d.file.split('/').includes('..'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [upstream, out] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'report.txt'), `${process.env.DRIFT ?? ''}\n`);
  for (const { id, file, ours } of driftedFiles(process.env.DRIFT ?? '')) {
    const theirs = path.join(upstream, file);
    const r = spawnSync('git', ['diff', '--no-index', '--no-ext-diff', '--', ours, theirs], {
      encoding: 'utf8',
      maxBuffer: 1 << 28,
    });
    // 0 is no difference and 1 a difference; anything else means git could not compare them.
    if (r.status > 1) throw new Error(`${id}: ${r.stderr}`);
    fs.writeFileSync(path.join(out, `${id}.diff`), r.stdout || 'The files have the same text.\n');
    console.log(`${id}: ${r.stdout.split('\n').length} diff lines against ${file}`);
  }
}
