import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppRuntime } from "@/components/screen/app-runtime";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Plania Light",
  description: "Ventana de solo lectura a Plania.",
  applicationName: "Plania Light",
  robots: { index: false, follow: false },
  // The tab icon gains an amber dot while something waits on the owner (live-pulse.tsx swaps it).
  icons: { icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }], apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Light", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { themeColor: "#050507", colorScheme: "dark", viewportFit: "cover" };

/**
 * Every page is rendered per request, none prerendered: the content-security policy (`src/proxy.ts`) only lets
 * scripts run that carry the request's nonce, and Next can only stamp a nonce on HTML it renders for that
 * request. A prerendered shell would ship scripts without one and the page would never start. Data is still
 * cached (`src/server/screen-data.ts`) and pages still stream behind their skeletons.
 */
export const instant = false;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection();
  return (
    <html lang="es" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        {children}
        {/* Reads the path (for the vitals it reports), which only exists at request time. */}
        <Suspense fallback={null}>
          <AppRuntime />
        </Suspense>
      </body>
    </html>
  );
}
