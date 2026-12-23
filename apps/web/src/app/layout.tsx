import type { Metadata } from "next";
import { Bricolage_Grotesque, Instrument_Sans, JetBrains_Mono } from "next/font/google";
import { SmoothScroll } from "@/components/marketing/smooth-scroll";
import { WorldLayer } from "@/components/marketing/world-layer";
import "./globals.css";

/*
 * Two families, one job each.
 *
 * Instrument Sans is the structural face -- a grotesque with enough character to
 * hold at 140px, and deliberately not Inter, which the app itself uses and which
 * is the reflex choice on every other dark SaaS page.
 *
 * JetBrains Mono appears only inside evidence quotes. That is semantic rather
 * than decorative: monospace means these are the words as they were written,
 * unedited, which is the entire promise of the product.
 */
const display = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono-face",
  display: "swap",
});

const landing = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-landing",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Brainstorm Studio",
  description:
    "Know your market before you build. Brainstorm Studio explores competitors, customer needs, and the next step for your idea, with sources you can check.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${mono.variable} ${landing.variable}`}>
      <body className="min-h-dvh antialiased">
        {/*
          Ambient light, particles and grain are NOT here. They are marketing
          ground, and the workspace is not marketing -- see `PageAtmosphere`,
          which the landing page and the verdict permalink render for
          themselves.
        */}
        {/*
          The globe lives here, above the routes, because a layout survives a
          route change and a page does not. See `world-layer.tsx`.
        */}
        <WorldLayer />
        <SmoothScroll>
          <div className="relative z-10">{children}</div>
        </SmoothScroll>
      </body>
    </html>
  );
}
