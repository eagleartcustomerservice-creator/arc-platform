import type { NextConfig } from 'next';
import path from 'node:path';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const nextConfig: NextConfig = {
  transpilePackages: ['@arc/shared'],
  output: 'standalone',
  outputFileTracingRoot: path.join(__dirname, '..'),
  eslint: {
    ignoreDuringBuilds: true,
  },
  env: {
    NEXT_PUBLIC_API_URL: '/api',
    NEXT_PUBLIC_PORTAL: 'eagle-merch',
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${API_URL}/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
