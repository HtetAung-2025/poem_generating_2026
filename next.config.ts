import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: ".next-native",
  turbopack: process.env.NOVEL_VINEXT === "1" ? {} : {
    resolveAlias: {
      "cloudflare:workers": "./lib/cloudflare-env.ts",
    },
  },
};

export default nextConfig;
