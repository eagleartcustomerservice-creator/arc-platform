import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';
import path from 'node:path';

const baseConfig: NextConfig = {
  transpilePackages: ['@arc/shared'],
  output: 'standalone',
  outputFileTracingRoot: path.join(__dirname, '..'),
  eslint: {
    ignoreDuringBuilds: true,
  },
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000',
    NEXT_PUBLIC_PORTAL: 'lab-console',
  },
};

const nextConfig = (phase: string): NextConfig => ({
  ...baseConfig,
  // Keep dev and build artifacts separated to avoid stale mixed chunk/runtime state.
  distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
  // Use non-eval source maps so the backend CSP (no unsafe-eval) doesn't block
  // webpack's HMR runtime in development.
  webpack(config, { dev }) {
    if (dev) {
      config.devtool = 'cheap-module-source-map';
    }
    return config;
  },
});

export default nextConfig;
