import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "geolocation=(), payment=(), usb=()" }
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // A new value on every build lets open pages and the Windows app notice that an update is available.
  env: { NEXT_PUBLIC_BUILD_ID: process.env.SOURCE_COMMIT || process.env.NEXT_PUBLIC_BUILD_ID || String(Date.now()) },
  // Standalone output keeps the production Docker image small (only traced runtime files).
  output: "standalone",
  // CI runs ESLint and TypeScript; the production Docker build skips them to save server memory and time.
  eslint: { ignoreDuringBuilds: process.env.BELORA_SKIP_BUILD_CHECKS === "1" },
  typescript: { ignoreBuildErrors: process.env.BELORA_SKIP_BUILD_CHECKS === "1" },
  webpack(config, { isServer, webpack }) {
    if (!isServer) {
      // OpenCascade's Emscripten loader imports node:module only when it runs under Node; the browser never needs it.
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^node:module$/, (resource: { request: string }) => { resource.request = "module"; }));
      config.resolve.fallback = { ...config.resolve.fallback, module: false };
    }
    return config;
  },
  async headers() {
    const headers = [...securityHeaders];
    if (process.env.NODE_ENV === "production") {
      headers.push({ key: "Strict-Transport-Security", value: "max-age=31536000" });
    }
    return [
      { source: "/:path*", headers },
      // Parts library files are named by content hash and never change.
      { source: "/parts/f/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/parts/index.json", headers: [{ key: "Cache-Control", value: "public, max-age=3600" }] }
    ];
  }
};

export default nextConfig;
