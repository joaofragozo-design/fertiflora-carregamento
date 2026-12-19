import type { NextConfig } from 'next'

/**
 * O FertiLog roda dentro do portal (fertiflora.vercel.app/logistica). O portal repassa
 * /logistica/* para este projeto, então tudo aqui mora debaixo de /logistica.
 *
 * O endereço antigo (fertiflora-carregamento.vercel.app) continua respondendo:
 * - telas e links já enviados (inclusive /chegada/... dos motoristas) redirecionam para o portal;
 * - /api/* sem o prefixo continua funcionando (o Apps Script de fórmulas/créditos chama assim),
 *   reescrito para este próprio projeto — o único jeito que o Next aceita fora do basePath.
 */
const BASE = '/logistica'
// PORTAL_URL só existe na produção da Vercel (e num teste local do portal): no desenvolvimento e
// nas prévias da Vercel o app funciona sozinho no próprio endereço, sem redirecionar para o portal.
const PORTAL = process.env.PORTAL_URL ?? ''
const PROPRIO = process.env.APP_URL_PROPRIA ?? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? 'fertiflora-carregamento.vercel.app'}`

const nextConfig: NextConfig = {
  basePath: BASE,
  env: { NEXT_PUBLIC_BASE_PATH: BASE, NEXT_PUBLIC_PORTAL_URL: PORTAL },
  experimental: {
    serverActions: { allowedOrigins: ['fertiflora.vercel.app', 'fertiflora-carregamento.vercel.app', ...(PORTAL ? [new URL(PORTAL).host] : [])] },
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
    ],
  },
  async redirects() {
    if (!PORTAL) return []
    return [
      {
        source: '/:caminho((?!logistica(?:/|$)|api/|_next/).*)',
        destination: `${PORTAL}${BASE}/:caminho`,
        basePath: false,
        permanent: false,
      },
    ]
  },
  async rewrites() {
    if (!PORTAL) return []
    return {
      beforeFiles: [{ source: '/api/:caminho*', destination: `${PROPRIO}${BASE}/api/:caminho*`, basePath: false }],
      afterFiles: [],
      fallback: [],
    }
  },
}

export default nextConfig
