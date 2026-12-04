import type { Metadata, Viewport } from "next";
import { Fraunces, Nunito } from "next/font/google";
import Link from "next/link";
import { Gate } from "@/components/gate";
import "./globals.css";

export const instant = false;

const nunito = Nunito({
  subsets: ["latin", "latin-ext"],
  weight: ["600", "700", "800"],
  variable: "--font-nunito",
});

const fraunces = Fraunces({
  subsets: ["latin", "latin-ext"],
  variable: "--font-fraunces",
});

export const metadata: Metadata = {
  title: "ToonTale",
  description: "Tell a story in your own words. Get a short cartoon you can save or share.",
  applicationName: "ToonTale",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "ToonTale", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#f4efe4",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${nunito.variable} ${fraunces.variable} h-full`}>
      <body className="min-h-dvh bg-paper font-sans text-ink antialiased">
        <header
          className="sticky top-0 z-30 border-b-2 border-ink bg-paper/95 backdrop-blur"
          style={{ paddingTop: "env(safe-area-inset-top)" }}
        >
          <div className="mx-auto flex h-16 max-w-lg items-center justify-between px-4">
            <Link href="/" className="flex items-center gap-2 text-2xl font-extrabold">
              <span className="grid h-11 w-11 place-items-center rounded-2xl border-2 border-ink bg-clay font-display text-2xl text-white">
                T
              </span>
              ToonTale
            </Link>
            <Link
              href="/history"
              className="inline-flex h-12 items-center rounded-2xl border-2 border-ink bg-card px-4 text-base font-extrabold"
            >
              My videos
            </Link>
          </div>
        </header>
        <Gate>{children}</Gate>
      </body>
    </html>
  );
}
