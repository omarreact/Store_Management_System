/** @type {import('next').NextConfig} */
const isGitHubPages = process.env.GITHUB_PAGES === "true";
const isStaticExport = process.env.STATIC_EXPORT === "true";
const pagesBasePath = "/Store_Management_System";

const nextConfig = {
  reactStrictMode: true,
  // Lets the browser code (service worker registration) know the sub-path on GitHub Pages; empty on a domain root.
  env: { NEXT_PUBLIC_BASE_PATH: isGitHubPages ? pagesBasePath : "" },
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
      : {
          // Old bookmarks: the shop app moved from / to /app/ (static hosts get the same rules from .htaccess).
          async redirects() {
            return ["pos", "products", "purchases", "parties", "reports", "settings"].map((p) => ({
              source: `/${p}`,
              destination: `/app/${p}`,
              permanent: true,
            }));
          },
        }),
};

export default nextConfig;
