import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["@react-pdf/renderer", "exceljs", "mammoth", "unpdf", "jszip"],
  // The report reads its fonts from disk, which Vercel cannot detect by itself.
  outputFileTracingIncludes: { "/api/**": ["./node_modules/@fontsource/caladea/files/*.woff"] },
  devIndicators: false,
};
export default config;
