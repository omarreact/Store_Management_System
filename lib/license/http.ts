import { blobStore, type JsonStore } from './server';

// The Windows app (pinstore://app) and the cPanel copy call this API from other origins.
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store',
};

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });
export const preflight = () => new Response(null, { status: 204, headers: CORS });

let cached: Promise<JsonStore> | null = null;
export const store = () => (cached ??= blobStore());

export async function readJson<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

export const cleanDeviceId = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(v) ? v : null);
export const cleanText = (v: unknown, max = 80) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').slice(0, max) : undefined);
