// Static export (Windows app, cPanel, GitHub Pages). The license API (app/api) only runs on Vercel and
// cannot be statically exported, so it is moved aside for the build and always put back.
import { execSync } from 'node:child_process';
import { existsSync, renameSync } from 'node:fs';

const api = 'app/api';
const parked = '.api-parked';
if (existsSync(parked) && !existsSync(api)) renameSync(parked, api); // recover from an interrupted build
const moved = existsSync(api);
if (moved) renameSync(api, parked);
try {
  execSync('next build', { stdio: 'inherit', env: { ...process.env, STATIC_EXPORT: process.env.GITHUB_PAGES === 'true' ? '' : 'true' } });
} finally {
  if (moved) renameSync(parked, api);
}
