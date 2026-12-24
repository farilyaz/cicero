import type { Metadata } from "next";
import { Suspense } from "react";
import "@fontsource-variable/hanken-grotesk";
import "@fontsource/caladea/400.css";
import "@fontsource/caladea/700.css";
import "./globals.css";
import { Shell } from "@/components/shell";

export const metadata: Metadata = { title: "Cicero", description: "Audit company documents against ISO, SOC 2 and other standards.", robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><Suspense><Shell>{children}</Shell></Suspense></body>
    </html>
  );
}
