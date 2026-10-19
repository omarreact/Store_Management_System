import type { Config } from 'tailwindcss';
const config: Config = { content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'], theme: { extend: { colors: { ink: '#14221b', forest: '#176b4d', mint: '#e7f4ed', cream: '#f7f8f5', line: '#e8ece8' }, boxShadow: { soft: '0 8px 30px rgba(23, 43, 32, .06)' } } }, plugins: [] };
export default config;
