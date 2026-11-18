import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

// Dev-only reverse proxy, so `npm run dev` behaves like the nginx gateway
// does in Docker: the browser calls the page's own origin and Next forwards
// /api and /uploads to the backend.
//
// Without this, host-native development would be the only place using an
// absolute API URL, which means CORS, a second code path, and no way to test
// a tenant business domain locally - the whole point being that
// http://acme.localhost:3000 must work the same as it does behind the
// gateway.
//
// Production deliberately returns nothing: nginx owns these paths there, and
// a second rewrite would be a conflicting path to the same place.
const API_PROXY_TARGET = process.env.API_PROXY_TARGET ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker runtime image. Note that
  // .next/static is NOT included in standalone output and must be copied
  // separately -- see the Dockerfile.
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  async rewrites() {
    if (process.env.NODE_ENV === "production") return [];
    return [
      { source: "/api/:path*", destination: `${API_PROXY_TARGET}/api/:path*` },
      // getUploadsOrigin() resolves to "" from a relative APP_API_URL, so
      // uploadUrl() produces /uploads/<path> - which needs forwarding too.
      { source: "/uploads/:path*", destination: `${API_PROXY_TARGET}/uploads/:path*` },
    ];
  },
};

export default nextConfig;
