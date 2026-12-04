import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The dev server starts as localhost. A phone, and 127.0.0.1, use a
  // different host. Without this, the page paints but buttons do nothing.
  allowedDevOrigins: ["127.0.0.1", "*.*.*.*"],
  serverExternalPackages: ["@andresaya/edge-tts"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
