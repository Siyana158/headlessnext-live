import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // WordPress decides the trailing slash.
  skipTrailingSlashRedirect: true,
  poweredByHeader: false,
};

export default nextConfig;
