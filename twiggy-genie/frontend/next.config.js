/** @type {import('next').NextConfig} */
const nextConfig = {
  compress: true,

  images: {
    // Serve local /public/photos/*.jpg and /public/*.svg without Next.js
    // optimizer (optimizer needs a running server; local static files are
    // served directly by the web server / CDN in production).
    unoptimized: true,
    dangerouslyAllowSVG: true,
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com', pathname: '/**' },
      { protocol: 'https', hostname: 'source.unsplash.com', pathname: '/**' },
      { protocol: 'https', hostname: 'www.themealdb.com', pathname: '/**' },
    ],
    minimumCacheTTL: 86400,
  },

  experimental: {
    optimisticClientCache: true,
  },
};

module.exports = nextConfig;
