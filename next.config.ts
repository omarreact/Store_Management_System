import type { NextConfig } from 'next';

// One source tree, two targets: hosted Next.js and fully bundled offline applications.
const native = process.env.PINSTORE_NATIVE_EXPORT === '1';
const config: NextConfig = {
  ...(native ? { output: 'export' as const, trailingSlash: true, images: { unoptimized: true } } : {})
};
export default config;
