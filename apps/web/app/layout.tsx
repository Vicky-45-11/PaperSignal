import type { Metadata, Viewport } from "next";
import { Geist, IBM_Plex_Mono, Instrument_Serif } from "next/font/google";
import Script from "next/script";
import { Providers } from "@/components/providers";
import "./globals.css";

const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-instrument", display: "swap" });
const sans = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex", display: "swap" });

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "PaperSignal — Find the signal in the past", template: "%s · PaperSignal" },
  description: "PaperSignal turns years of examination papers into evidence-backed topic patterns, explainable priorities and a study strategy built around you.",
  applicationName: "PaperSignal",
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: "PaperSignal", title: "PaperSignal — Find the signal in the past",
    description: "Academic intelligence for past examination papers. Explainable, evidence-linked, private by default.", images: ["/og.png"] },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
  icons: { icon: [{ url: `${BASE}/favicon.svg`, type: "image/svg+xml" }], apple: `${BASE}/apple-touch-icon.png` },
};

export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F4F1E8" }, { media: "(prefers-color-scheme: dark)", color: "#101512" }] };

const themeInit = `try{var p=JSON.parse(localStorage.getItem('papersignal.prefs')||'{}').state||{};if(p.theme==='observatory')document.documentElement.dataset.theme='observatory';if(p.motion==='reduced')document.documentElement.dataset.motion='reduced'}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <body>
        <Script id="theme-init" strategy="beforeInteractive">{themeInit}</Script>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:bg-bg focus:px-3 focus:py-2 focus:border">Skip to content</a>
        <div id="__root">
          <Providers>{children}</Providers>
        </div>
      </body>
    </html>
  );
}
