import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { TelemetryProvider } from "@/components/TelemetryProvider";
import { LiveTelemetryBar } from "@/components/LiveTelemetryBar";
import { CommandPalette } from "@/components/CommandPalette";
import { CricketBackdrop } from "@/components/CricketBackdrop";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "CREASE. — Beyond scores. Read the game.",
  description:
    "Modern Cricket Intelligence & Tactical Telemetry platform powered by live scores and ball-by-ball analytics.",
};

const themeInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('crease-theme');
    if (saved === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} dark`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="relative font-sans antialiased selection:bg-emerald-500 selection:text-zinc-950">
        <div aria-hidden="true" className="grid-backdrop" />
        <div aria-hidden="true" className="stadium-watermark" />
        <CricketBackdrop />
        <TelemetryProvider>
          <LiveTelemetryBar />
          {children}
          <CommandPalette />
        </TelemetryProvider>
      </body>
    </html>
  );
}
