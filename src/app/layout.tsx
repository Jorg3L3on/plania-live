import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppRuntime } from "@/components/screen/app-runtime";
import { THEME_COLOR, THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

// Inter for text, JetBrains Mono for labels, keys and clocks. Self-hosted by next/font, so `font-src 'self'` holds.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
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

// One theme colour per scheme; an explicit choice in the header overrides both (src/lib/theme.ts).
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.night },
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.day },
  ],
  colorScheme: "dark light",
  viewportFit: "cover",
};

/**
 * Every page is rendered per request, none prerendered: the content-security policy (`src/proxy.ts`) only lets
 * scripts run that carry the request's nonce, and Next can only stamp a nonce on HTML it renders for that
 * request. A prerendered shell would ship scripts without one and the page would never start. Data is still
 * cached (`src/server/screen-data.ts`) and pages still stream behind their skeletons.
 */
export const instant = false;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection();
  // The theme script runs before the first paint, so it needs the request's nonce like every other script.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="es" className={`${inter.variable} ${jetbrains.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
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
