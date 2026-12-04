import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingIncludes: {
    "/**": ["./drizzle/**/*"],
  },
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ["sql.js"],
};

export default nextConfig;
