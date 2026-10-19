import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve('out');
const routes = ['index.html','pos/index.html','products/index.html','purchases/index.html',
  'parties/index.html','reports/index.html','settings/index.html','install/index.html',
  'dev-test/index.html'];

let failed = false;
for (const file of routes) {
  const abs = join(root, file);
  if (!existsSync(abs)) { console.error('Missing offline route:', file); failed = true; continue; }
  const html = readFileSync(abs, 'utf8');
  if (!html.includes('/_next/')) {
    console.error('Exported route has no compiled Next.js assets:', file); failed = true;
  }
  const matches = [...html.matchAll(/(?:src|href)="(\/_next\/[^"#?]+)"/g)];
  for (const [, asset] of matches) {
    if (!existsSync(join(root, asset.slice(1)))) {
      console.error('Missing runtime asset:', asset, 'referenced in', file);
      failed = true;
    }
  }
}
if (!existsSync(join(root, 'manifest.webmanifest'))) {
  console.error('Missing PWA manifest'); failed = true;
}
if (failed) process.exit(1);
console.log('Verified', routes.length, 'standalone routes, runtime assets, and PWA manifest.');
