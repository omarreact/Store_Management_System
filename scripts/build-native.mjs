import { spawnSync } from 'node:child_process';
const windows = process.platform === 'win32';
const cmd = windows ? 'cmd.exe' : 'npm';
const args = windows ? ['/d', '/s', '/c', 'npm run build'] : ['run', 'build'];
const result = spawnSync(cmd, args, {
  stdio: 'inherit',
  env: { ...process.env, PINSTORE_NATIVE_EXPORT: '1' }
});
if (result.error) { console.error(result.error); process.exit(1); }
process.exit(result.status ?? 1);
