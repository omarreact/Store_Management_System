/** @type {import('next').NextConfig} */
const isNative = process.env.PINSTORE_NATIVE_EXPORT === '1';
const nextConfig = {
  reactStrictMode: true,
  ...(isNative ? {
    output: 'export',
    trailingSlash: true,
    images: { unoptimized: true }
  } : {})
};
export default nextConfig;
