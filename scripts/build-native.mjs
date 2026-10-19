import { spawnSync } from 'node:child_process';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npm, ['run', 'build'], {
  stdio: 'inherit',
  env: { ...process.env, PINSTORE_NATIVE_EXPORT: '1' }
});
if (result.error) { console.error(result.error); process.exit(1); }
process.exit(result.status ?? 1);
