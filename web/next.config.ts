import type { NextConfig } from 'next';
import path from 'path';

const repoRoot = path.join(__dirname, '../');
const emptyModulePath = './config/empty-browser-module.js';

const nextConfig: NextConfig = {
  allowedDevOrigins: process.env.BLERT_ALLOWED_DEV_ORIGINS?.split(','),
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'sprites.blert.io',
        pathname: '/items/**',
      },
    ],
  },
  output: 'standalone',
  outputFileTracingRoot: repoRoot,
  redirects: () => {
    return [
      {
        source: '/challenges/colosseum/:id',
        destination: '/challenges/colosseum/:id/overview',
        permanent: true,
      },
      {
        source: '/challenges/colosseum/:id/waves',
        destination: '/challenges/colosseum/:id/overview',
        permanent: true,
      },
      {
        source: '/challenges/colosseum/:id/waves/:number([^0-9]+)',
        destination: '/challenges/colosseum/:id/overview',
        permanent: true,
      },
      {
        source: '/challenges/inferno/:id',
        destination: '/challenges/inferno/:id/overview',
        permanent: true,
      },
      {
        source: '/challenges/inferno/:id/waves',
        destination: '/challenges/inferno/:id/overview',
        permanent: true,
      },
      {
        source: '/challenges/inferno/:id/waves/:number([^0-9]+)',
        destination: '/challenges/inferno/:id/overview',
        permanent: true,
      },
      {
        source: '/raids/tob/:id',
        destination: '/raids/tob/:id/overview',
        permanent: true,
      },
      {
        source: '/raids/tfa/:id',
        destination: '/raids/tfa/:id/overview',
        permanent: true,
      },
      {
        source: '/challenges/mokhaiotl/:id',
        destination: '/challenges/mokhaiotl/:id/overview',
        permanent: true,
      },
      {
        source: '/challenges/mokhaiotl/:id/delves',
        destination: '/challenges/mokhaiotl/:id/overview',
        permanent: true,
      },
      {
        source: '/search',
        destination: '/search/challenges',
        permanent: true,
      },
      {
        source: '/guides/blert/install',
        destination: '/guides/blert/getting-started',
        permanent: true,
      },
    ];
  },
  serverExternalPackages: [
    '@react-email/components',
    '@react-email/render',
    'prom-client',
    'winston',
  ],
  turbopack: {
    resolveExtensions: ['.ts', '.tsx', '.js', '.jsx'],
    resolveAlias: {
      fs: {
        browser: emptyModulePath,
      },
      'fs/promises': {
        browser: emptyModulePath,
      },
    },
    rules: {
      '*.svg': {
        loaders: ['@svgr/webpack'],
        as: '*.js',
      },
      '*.mdx': {
        loaders: ['./config/raw-loader.js'],
        as: '*.js',
      },
    },
  },
  typescript: {
    ignoreBuildErrors: process.env.BLERT_SKIP_BUILD_TYPECHECK === 'true',
  },
};

export default nextConfig;
