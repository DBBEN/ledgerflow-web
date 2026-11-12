import type { NextConfig } from "next";

// cacheComponents is intentionally off: every page is per-user and per-organization,
// so pages render dynamically (see docs/ARCHITECTURE.md §2).
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  serverExternalPackages: ["@react-pdf/renderer"],
  // Customers attach a payment screenshot of up to 10 MB when reporting a payment.
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
};

export default nextConfig;
