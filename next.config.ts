import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,
  serverExternalPackages: ["@prisma/client", "prisma", "pg", "mysql2", "quickjs-emscripten"],
};

export default nextConfig;
