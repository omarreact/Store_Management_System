import { createApp } from '../src/app.js';

const app = createApp();
// Reuse the standard Node request listener without opening a listening socket.
export default app.listeners('request')[0];
