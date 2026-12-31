#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

const steps = [
  { name: 'Bundle client app', cmd: 'npm', args: ['run', 'build'] },
  { name: 'Lint Firestore security rules', cmd: 'npm', args: ['run', 'lint'] },
  { name: 'Run server & behavioral tests', cmd: 'npm', args: ['test'] }
];

for (const step of steps) {
  process.stdout.write(`\n=== ${step.name} ===\n`);
  const res = spawnSync(step.cmd, step.args, { stdio: 'inherit' });
  if (res.status !== 0) {
    process.stderr.write(`\nGate failed at: ${step.name}\n`);
    process.exit(res.status || 1);
  }
}

process.stdout.write('\nSunRise Gate: PASS\n');
