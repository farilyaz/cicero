import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["@react-pdf/renderer", "exceljs", "mammoth", "unpdf", "jszip"],
  // The report reads its fonts from disk, which Vercel cannot detect by itself.
  outputFileTracingIncludes: { "/api/**": ["./node_modules/@fontsource/caladea/files/*.woff"] },
  devIndicators: false,
  poweredByHeader: false,
  // Without these, another site could show Cicero invisibly under its own buttons and have people press Delete.
  headers: async () => [{ source: "/:path*", headers: [
    { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'" },
    { key: "X-Frame-Options", value: "SAMEORIGIN" }, { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "same-origin" }, { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ] }],
};
export default config;
