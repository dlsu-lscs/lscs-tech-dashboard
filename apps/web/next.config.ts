import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const root = fileURLToPath(new URL('../..', import.meta.url));

const config: NextConfig = {
  // Set in the Dockerfile, to copy only what the image needs.
  ...(process.env.STANDALONE && { output: 'standalone' as const, outputFileTracingRoot: root }),
  turbopack: { root },
  transpilePackages: ['@lscs/shared'],
  poweredByHeader: false,
  // The default corner covers the user menu.
  devIndicators: { position: 'bottom-right' },
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Sign-in and the API's origin check only accept one address, so send the other local one there.
  redirects: async () =>
    process.env.NODE_ENV === 'development'
      ? [
          {
            source: '/:path*',
            has: [{ type: 'host', value: '127.0.0.1' }],
            destination: 'http://localhost:3000/:path*',
            permanent: false,
          },
        ]
      : [],
  // Traefik sends /api to the API in production. Locally, Next.js does the same.
  rewrites: async () => [
    {
      source: '/api/:path*',
      destination: `${process.env.API_URL ?? 'http://127.0.0.1:4000'}/api/:path*`,
    },
  ],
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'same-origin' },
      ],
    },
  ],
};
export default config;
