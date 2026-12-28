import type { NextConfig } from "next";

const supabaseOrigin = (() => {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
})();

// The browser talks to Supabase (REST/auth/storage) and, for the live
// teacher, to the Gemini Live WebSocket endpoint.
const connectSrc = ["'self'"];
if (supabaseOrigin) connectSrc.push(supabaseOrigin);
connectSrc.push("wss://generativelanguage.googleapis.com");
connectSrc.push("https://youglish.com");

// Signed MP3 URLs point at Supabase Storage; demo mode streams from /api.
const mediaSrc = ["'self'", "blob:"];
if (supabaseOrigin) mediaSrc.push(supabaseOrigin);

const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://youglish.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://i.ytimg.com https://youglish.com",
  `connect-src ${connectSrc.join(" ")}`,
  `media-src ${mediaSrc.join(" ")}`,
  "font-src 'self' data:",
  "frame-src 'self' https://youglish.com https://www.youtube.com https://www.youtube-nocookie.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "microphone=(self), camera=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ["msedge-tts", "ws", "unpdf"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
