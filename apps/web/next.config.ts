import type { NextConfig } from 'next';

// Server-side only: the browser calls same-origin /api/* and Next.js proxies to the backend,
// so no backend URL, token, or CORS configuration is needed in client code.
const apiUrl = process.env.API_URL ?? 'http://localhost:3001';

const nextConfig: NextConfig = {
  transpilePackages: ['@ai-sonar/shared'],
  poweredByHeader: false,
  experimental: {
    // Claude analyses and comment posting can take longer than the 30 s proxy default.
    proxyTimeout: 150_000,
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }];
  },
};

export default nextConfig;
