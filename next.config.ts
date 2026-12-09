import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: __dirname,
  outputFileTracingExcludes: {
    "/*": ["./data/**/*"],
  },
  serverExternalPackages: ["better-sqlite3", "@prisma/client", "@prisma/adapter-pg"],
};

export default nextConfig;
