import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  eslint: { ignoreDuringBuilds: true },
  env: {
    NEXT_PUBLIC_EF_SIDECAR_URL: process.env.NEXT_PUBLIC_EF_SIDECAR_URL ?? 'http://localhost:8080',
    NEXT_PUBLIC_PORTAL: 'ef-control',
  },
};

export default nextConfig;
