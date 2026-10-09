import { fileURLToPath } from 'node:url';
import { createApp, appOrigin } from './app.js';
export { createApp, appOrigin } from './app.js';

// Local/persistent-server launcher. Vercel invokes api/index.js instead.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.env.NODE_ENV === 'production' && !appOrigin().startsWith('https://')) throw new Error('Set APP_ORIGIN to the exact HTTPS origin in production.');
  createApp().listen(Number(process.env.PORT || 3000), () => console.info('Birth verification app listening.'));
}
