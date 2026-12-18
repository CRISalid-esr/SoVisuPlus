import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_SUPPORTED_LOCALES: process.env.NEXT_PUBLIC_SUPPORTED_LOCALES,
    NEXT_PUBLIC_ORCID_URL: process.env.NEXT_PUBLIC_ORCID_URL,
    NEXT_PUBLIC_BASE_URL: process.env.NEXT_PUBLIC_BASE_URL,
    NEXT_PUBLIC_CAS_URL: process.env.NEXT_PUBLIC_CAS_URL,
    NEXT_PUBLIC_INSTITUTION_NAME: process.env.NEXT_PUBLIC_INSTITUTION_NAME,
    NEXT_PUBLIC_ORCID_SCOPES: process.env.NEXT_PUBLIC_ORCID_SCOPES,
    NEXT_PUBLIC_ORCID_CLIENT_ID: process.env.NEXT_PUBLIC_ORCID_CLIENT_ID,
  },
  // for docker https://github.com/vercel/next.js/tree/canary/examples/with-docker
  output: 'standalone',
  reactStrictMode: true,
  // Excludes test files from the build type-check (dev dependencies are absent in Docker)
  typescript: {
    tsconfigPath: 'tsconfig.build.json',
  },
  experimental: {
    // Keeps Lingui 5 message ids until the Lingui CLI moves to v6
    swcPlugins: [['@lingui/swc-plugin', { useLinguiV5IdGeneration: true }]],
    proxyPrefetch: 'flexible',
  },
  webpack: (config) => {
    config.module.rules.push({
      test: /\.svg$/,
      use: ['@svgr/webpack'],
    })
    return config
  },
}

export default nextConfig
