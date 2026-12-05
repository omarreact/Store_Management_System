/** @type {import('next').NextConfig} */
const isGitHubPages = process.env.GITHUB_PAGES === "true";
const isStaticExport = process.env.STATIC_EXPORT === "true";
const pagesBasePath = "/Store_Management_System";

const nextConfig = {
  reactStrictMode: true,
  ...(isGitHubPages
    ? {
        output: "export",
        trailingSlash: true,
        images: { unoptimized: true },
        basePath: pagesBasePath,
        assetPrefix: pagesBasePath,
      }
    : isStaticExport
      ? {
          // Static export served from a domain root (used for cPanel hosting).
          output: "export",
          trailingSlash: true,
          images: { unoptimized: true },
        }
      : {}),
};

export default nextConfig;
