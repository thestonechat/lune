import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Providers } from "@/components/shell/providers";
import { DevScenarios } from "@/components/dev/dev-scenarios-loader";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const instrumentSerif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: { default: "Lune", template: "%s · Lune" },
  description: "The wallet you can safely hand to an AI. Allowance, not keys — enforced on Solana.",
  applicationName: "Lune",
  appleWebApp: { capable: true, title: "Lune", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a111d" },
    { media: "(prefers-color-scheme: light)", color: "#0a111d" },
  ],
};

/** Applies a saved day/night preference before first paint (night is the default). */
const themeScript = `(function(){try{var t=localStorage.getItem("lune.theme");if(t==="light")document.documentElement.setAttribute("data-theme","light")}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable} ${instrumentSerif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>
          {children}
          <DevScenarios />
        </Providers>
      </body>
    </html>
  );
}
