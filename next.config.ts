import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["@react-pdf/renderer", "exceljs", "mammoth", "unpdf", "jszip"],
  devIndicators: false,
};
export default config;
